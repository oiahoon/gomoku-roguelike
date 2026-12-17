-- The edge validates the 1–12 character base. Only this RPC assigns a tag.
-- An empty tag is the unnumbered name and participates in the unique index.
alter table public.yijing_results
  add column if not exists name_suffix text not null default ''
    check (name_suffix = '' or name_suffix ~ '^#[0-9]{4,}$');

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.yijing_results'::regclass and conname='yijing_base_no_tag'
  ) then
    alter table public.yijing_results add constraint yijing_base_no_tag
      check (strpos(nickname,'#')=0);
  end if;
end $migration$;

-- Keep the earliest existing score unnumbered. Rotate through four-digit
-- numbers from one random starting point per group, without changing scores,
-- timestamps, player keys, or tags assigned by a previous successful run.
with existing as (
  select board, player, lower(nickname) as name_key, row_number() over names as position_in_group
  from public.yijing_results where name_suffix=''
  window names as (partition by board, lower(nickname) order by scored_at, player)
), offsets as materialized (
  select board, name_key, floor(random()*10000)::int as start_at
  from existing where position_in_group=2
)
update public.yijing_results s set name_suffix='#' ||
  case when e.position_in_group<=10001
    then lpad(((o.start_at+e.position_in_group-2)%10000)::text,4,'0')
    else (e.position_in_group-2)::text end
from existing e join offsets o using (board,name_key)
where e.position_in_group>1 and s.board=e.board and s.player=e.player;

create unique index if not exists yijing_display_name
  on public.yijing_results (board, lower(nickname), name_suffix);

create or replace function public.yijing_rank(b text, p text, entry jsonb, withdraw boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  leaders jsonb;
  own_row jsonb;
  changed boolean := false;
  base text := entry->>'name';
  previous public.yijing_results%rowtype;
  tag text := '';
  start_at int;
  probe integer := 0;
begin
  -- Serialize writes to one player, then claims for one normalized name.
  -- Different lock namespaces and fixed acquisition order avoid lock cycles.
  -- Reads take neither lock. The unique index also guards direct writes.
  if withdraw or entry is not null then
    perform pg_advisory_xact_lock(hashtext('yijing.player'),hashtext(b||'/'||p));
  end if;
  if withdraw then
    delete from public.yijing_results where board=b and player=p;
    changed := found;
  elsif entry is not null then
    select * into previous from public.yijing_results where board=b and player=p;
    if lower(previous.nickname)=lower(base) then
      -- Keep the exact tag even when the plain name has since been released.
      tag := previous.name_suffix;
    else
      perform pg_advisory_xact_lock(hashtext('yijing.name'),hashtext(b||'/'||lower(base)));
      while exists (
        select 1 from public.yijing_results
        where board=b and lower(nickname)=lower(base) and name_suffix=tag
      ) loop
        -- Probe the four-digit space without replacement. Extend only when
        -- all 10,000 values are taken, so allocation cannot stall on a tie.
        if probe=0 then start_at := floor(random()*10000)::int; end if;
        tag := '#' || case when probe<10000
          then lpad(((start_at+probe)%10000)::text,4,'0')
          else probe::text end;
        probe := probe+1;
      end loop;
    end if;
    insert into public.yijing_results as s
      (board, player, nickname, name_suffix, points, turns, clears, streak, seed, starter)
    values (b,p,base,tag,(entry->>'score')::int,(entry->>'turn')::int,
      (entry->>'clears')::int,(entry->>'streak')::int,(entry->>'seed')::bigint,entry->>'starter')
    on conflict (board,player) do update set nickname=excluded.nickname,
      name_suffix=excluded.name_suffix, points=excluded.points, turns=excluded.turns,
      clears=excluded.clears, streak=excluded.streak, seed=excluded.seed,
      starter=excluded.starter, scored_at=clock_timestamp()
    where excluded.points>s.points or (excluded.points=s.points and excluded.turns<s.turns);
    changed := found;
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.rank),'[]'::jsonb) into leaders from (
    select row_number() over (order by points desc, turns, scored_at, player) as rank,
      nickname||name_suffix as name, points as score, turns as turn, clears, streak, seed, starter
    from public.yijing_results where board=b
    order by points desc, turns, scored_at, player limit 30
  ) r;
  select jsonb_build_object('score',s.points,'name',s.nickname||s.name_suffix,
    'baseName',s.nickname,'turn',s.turns,'rank',
    (select count(*)+1 from public.yijing_results t where t.board=b and
      (-t.points,t.turns,t.scored_at,t.player) < (-s.points,s.turns,s.scored_at,s.player)))
    into own_row from public.yijing_results s where s.board=b and s.player=p;
  return jsonb_build_object('board',b,'leaders',leaders,'mine',own_row,'changed',changed);
end $$;

revoke execute on function public.yijing_rank(text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.yijing_rank(text,text,jsonb,boolean) to service_role;
