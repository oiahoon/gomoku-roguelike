-- No direct browser access. Only the rules-verifying Edge Function can use these RPCs.
create table public.yijing_results (
  board text not null check (board = 'journey' or board ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'),
  player text not null check (player ~ '^[0-9a-f]{64}$'),
  nickname text not null check (char_length(nickname) between 1 and 12),
  points integer not null check (points between 1 and 100000000),
  turns integer not null check (turns between 1 and 320),
  clears integer not null check (clears between 1 and turns),
  streak integer not null check (streak between 1 and clears),
  seed bigint not null check (seed between 0 and 4294967295),
  starter text not null check (starter in ('plain','gold','lock','anchor')),
  scored_at timestamptz not null default clock_timestamp(),
  primary key (board, player)
);
create index yijing_leaders on public.yijing_results (board, points desc, turns, scored_at, player);
alter table public.yijing_results enable row level security;
revoke all on public.yijing_results from public, anon, authenticated;
grant select,insert,update,delete on public.yijing_results to service_role;

create table public.yijing_throttle (
  bucket text primary key, hit_at timestamptz not null default now(), hits int not null default 1
);
alter table public.yijing_throttle enable row level security;
revoke all on public.yijing_throttle from public, anon, authenticated;
grant select,insert,update,delete on public.yijing_throttle to service_role;
create index yijing_expiry on public.yijing_throttle (hit_at);

create function public.yijing_allowed(k text, ceiling integer) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
  delete from public.yijing_throttle where hit_at < now()-interval '10 minutes';
  insert into public.yijing_throttle as t (bucket) values (k)
  on conflict(bucket) do update set
    hits=case when t.hit_at < now()-interval '1 minute' then 1 else t.hits+1 end,
    hit_at=case when t.hit_at < now()-interval '1 minute' then now() else t.hit_at end
  returning hits into n;
  return n <= ceiling;
end $$;

create function public.yijing_rank(b text, p text, entry jsonb, withdraw boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare leaders jsonb; own_row jsonb; changed boolean := false;
begin
  if withdraw then
    delete from public.yijing_results where board=b and player=p;
    changed := found;
  elsif entry is not null then
    insert into public.yijing_results as s (board, player, nickname, points, turns, clears, streak, seed, starter)
      values (b,p, entry->>'name',(entry->>'score')::int,(entry->>'turn')::int,
        (entry->>'clears')::int,(entry->>'streak')::int,(entry->>'seed')::bigint,entry->>'starter')
    on conflict (board,player) do update set nickname=excluded.nickname, points=excluded.points,
      turns=excluded.turns, clears=excluded.clears, streak=excluded.streak,
      seed=excluded.seed, starter=excluded.starter, scored_at=clock_timestamp()
    where excluded.points>s.points or (excluded.points=s.points and excluded.turns<s.turns);
    changed := found;
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.rank),'[]'::jsonb) into leaders from (
    select row_number() over (order by points desc, turns, scored_at, player) as rank,
      nickname as name, points as score, turns as turn, clears, streak, seed, starter
    from public.yijing_results where board=b
    order by points desc, turns, scored_at, player limit 30
  ) r;
  select jsonb_build_object('score',s.points,'name',s.nickname,'turn',s.turns,'rank',
    (select count(*)+1 from public.yijing_results t where t.board=b and
      (-t.points,t.turns,t.scored_at,t.player) < (-s.points,s.turns,s.scored_at,s.player)))
    into own_row from public.yijing_results s where s.board=b and s.player=p;
  return jsonb_build_object('board',b,'leaders',leaders,'mine',own_row,'changed',changed);
end $$;

revoke execute on function public.yijing_rank(text,text,jsonb,boolean), public.yijing_allowed(text,integer) from public,anon,authenticated;
grant execute on function public.yijing_rank(text,text,jsonb,boolean), public.yijing_allowed(text,integer) to service_role;
