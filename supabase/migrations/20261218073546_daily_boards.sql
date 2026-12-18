-- A plain date is the fixed-seed challenge. The new day: namespace holds
-- ordinary adventure submissions. No earlier score is copied or re-dated.
alter table public.yijing_results
  drop constraint yijing_results_board_check,
  add constraint yijing_results_board_check check (
    board = 'journey' or board ~ '^(day:)?20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
  );

-- The Edge Function has already replayed the game. Only the database decides
-- which day receives it. Both writes share a transaction and a Beijing date.
create or replace function public.yijing_rank_v2(b text, p text, entry jsonb, withdraw boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  today constant text := to_char(statement_timestamp() at time zone 'Asia/Shanghai','YYYY-MM-DD');
  day_key text;
  boards text[] := array[b];
  target text;
  before_rank bigint;
  result jsonb;
  summary jsonb;
  changed boolean;
begin
  if b is null or withdraw is null or (withdraw and entry is not null) then
    raise exception 'Invalid rank action' using errcode='22023';
  end if;
  if b='journey' then
    if entry is not null then
      boards := array['journey','day:'||today];
    end if;
  else
    day_key := regexp_replace(b,'^day:','');
    if b !~ '^(day:)?20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or day_key>today then
      return jsonb_build_object('error','day');
    end if;
    begin
      perform day_key::date;
    exception when datetime_field_overflow or invalid_datetime_format then
      return jsonb_build_object('error','day');
    end;
    -- An old challenge can be read and withdrawn. A day: board can never be
    -- written directly. Midnight between Edge verification and SQL is safe.
    if entry is not null and (b<>today or entry->>'starter' is distinct from 'plain'
        or entry->>'seed' is distinct from replace(today,'-','')) then
      return jsonb_build_object('error','day');
    end if;
  end if;

  foreach target in array boards loop
    before_rank := null;
    changed := false;
    if withdraw or entry is not null then
      -- Use the same player lock and ordering as the original writer. The
      -- second call must run even if the historical best did not improve.
      perform pg_advisory_xact_lock(hashtext('yijing.player'),hashtext(target||'/'||p));
      select (
        select count(*)+1 from public.yijing_results t
        where t.board=target and (-t.points,t.turns,t.scored_at,t.player) <
                                  (-s.points,s.turns,s.scored_at,s.player)
      ) into before_rank from public.yijing_results s where s.board=target and s.player=p;
      changed := (public.yijing_rank(target,p,entry,withdraw)->>'changed')::boolean;
    end if;

    -- Return the count, top 30, personal result and nearest rival from one
    -- snapshot. No player hashes are returned. A rank of 32 still sees #31.
    with ranked as (
      select row_number() over standings as rank, player,
        nickname||name_suffix as name, nickname, points as score, turns as turn,
        clears, streak, seed, starter
      from public.yijing_results where board=target
      window standings as (order by points desc, turns, scored_at, player)
    ), me as (
      select * from ranked where player=p
    )
    select jsonb_build_object(
      'board',target,
      'count',(select count(*) from ranked),
      'changed',changed,
      'previousRank',before_rank,
      'leaders',coalesce((select jsonb_agg(to_jsonb(r)-'player'-'nickname' order by r.rank)
                            from ranked r where r.rank<=30),'[]'::jsonb),
      'mine',(select to_jsonb(m)-'player'-'nickname'||jsonb_build_object('baseName',m.nickname)
              from me m),
      'ahead',(select jsonb_build_object('rank',r.rank,'score',r.score,'turn',r.turn)
               from ranked r join me m on r.rank=m.rank-1)
    ) into summary;

    if target=b then
      result := summary;
    else
      result := result||jsonb_build_object('today',summary);
    end if;
  end loop;
  return result;
end $$;

revoke execute on function public.yijing_rank_v2(text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.yijing_rank_v2(text,text,jsonb,boolean) to service_role;
