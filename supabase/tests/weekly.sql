-- For an isolated test database with all migrations installed. The fixture
-- lives entirely in this transaction's temporary schema. No live scores or
-- credentials are read, copied, inserted or withdrawn.
begin;
create temporary table yijing_results (like public.yijing_results including all) on commit drop;
do $clone$
declare
  f regprocedure;
  definition text;
begin
  if has_function_privilege('anon','public.yijing_week(text,text)','execute')
     or has_function_privilege('authenticated','public.yijing_week(text,text)','execute')
     or not has_function_privilege('service_role','public.yijing_week(text,text)','execute')
  then raise exception 'Unexpected weekly RPC privileges'; end if;
  foreach f in array array['public.yijing_rank(text,text,jsonb,boolean)'::regprocedure,
                            'public.yijing_rank_v2(text,text,jsonb,boolean)'::regprocedure,
                            'public.yijing_week(text,text)'::regprocedure] loop
    definition := replace(pg_get_functiondef(f),'public.yijing_','pg_temp.yijing_');
    if position('FUNCTION pg_temp.yijing_' in definition)=0 or
       position('pg_temp.yijing_results' in definition)=0 or
       position('public.' in definition)>0 then
      raise exception 'Expected a fully isolated copy of %',f;
    end if;
    execute definition;
  end loop;
end $clone$;

set local time zone 'Pacific/Honolulu';
do $tests$
declare
  beijing constant date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  monday constant date := beijing-(extract(isodow from beijing)::int-1);
  wk constant text := 'week:2024-12-30';
  p1 constant text := repeat('a',64);
  p2 constant text := repeat('b',64);
  p3 constant text := repeat('c',64);
  guest constant text := repeat('d',64);
  bad text;
  res jsonb;
  item jsonb;
begin
  -- Reject malformed, non-Monday and future requests even with an empty board.
  foreach bad in array array[null::text,'','journey','2024-12-30','day:2024-12-30',
    'week:2024-12-31','week:2025-02-29','week:2025-1-06','week:2024-12-30x',
    'week:'||to_char(monday+7,'YYYY-MM-DD')] loop
    if pg_temp.yijing_week(bad,p1) is distinct from '{"error":"day"}'::jsonb then
      raise exception 'Unexpected week accepted %',bad;
    end if;
  end loop;
  res := pg_temp.yijing_week('week:'||to_char(monday,'YYYY-MM-DD'),p1);
  if (res @> '{"count":0,"mine":null,"leaders":[],"ahead":null,"changed":false,"previousRank":null}') is not true then
    raise exception 'Expected an empty current week';
  end if;

  -- Monday to Sunday across a year boundary. Two people claim the same
  -- case-insensitive public name on different days. Only selected days
  -- contribute to the aggregate turn count or time of achievement.
  insert into pg_temp.yijing_results
    (board,player,nickname,points,turns,clears,streak,seed,starter,scored_at)
  values
    ('2024-12-30',p1,'Old',800,21,2,1,20241230,'plain','2024-12-30 10:00+08'),
    ('2024-12-31',p1,'Old',700,23,2,1,20241231,'plain','2024-12-31 11:00+08'),
    ('2025-01-01',p1,'Old',500,24,2,1,20250101,'plain','2025-01-01 12:00+08'),
    ('2025-01-05',p1,'Nova',300,22,2,1,20250105,'plain','2025-01-05 12:00+08'),
    ('2025-01-02',p2,'nova',2000,66,8,3,20250102,'plain','2025-01-02 10:00+08'),
    ('2025-01-03',p3,'Sky',2000,66,8,3,20250103,'plain','2025-01-03 10:00+08'),
    ('journey',guest,'History',9300,40,8,3,42,'gold','2025-01-02 10:00+08'),
    ('day:2025-01-01',p1,'Adventure',9800,40,8,3,42,'plain','2025-01-01 10:00+08'),
    ('2024-12-29',guest,'LastWeek',9400,40,8,3,20241229,'plain','2024-12-29 10:00+08'),
    ('2025-01-06',guest,'NextWeek',9600,40,8,3,20250106,'plain','2025-01-06 10:00+08');

  res := pg_temp.yijing_week(wk,p1);
  if (res @> '{"board":"week:2024-12-30","count":3,"mine":{"rank":3,"days":4,"used":3,"best":800,"score":2000,"turn":68},
              "ahead":{"rank":2,"score":2000,"turn":66}}') is not true
     or res#>'{mine,dates}' is distinct from '["2024-12-30","2024-12-31","2025-01-01"]'::jsonb
     or res#>'{mine,played}' is distinct from '["2024-12-30","2024-12-31","2025-01-01","2025-01-05"]'::jsonb
     or jsonb_array_length(res->'leaders') is distinct from 3 then
    raise exception 'Wrong top-three-day score, selection, or week boundary';
  end if;
  if res#>>'{leaders,0,name}' is distinct from 'nova'
     or res#>>'{leaders,1,name}' is distinct from 'Sky'
     or ((res#>>'{mine,name}') ~ '^Nova#0[0-9]{4,}$') is not true
     or res#>>'{mine,name}' is distinct from res#>>'{leaders,2,name}' then
    raise exception 'Name collision, latest nickname or tiebreak error';
  end if;
  if ((res#>'{leaders,0}') @> '{"rank":1,"days":1,"used":1,"best":2000,"turn":66,"score":2000}') is not true then
    raise exception 'A single day must qualify for the week';
  end if;
  for item in select value from jsonb_array_elements(res->'leaders') loop
    if item-array['rank','score','turn','days','used','best','name']::text[] <> '{}'::jsonb then
      raise exception 'Unexpected public weekly leaderboard fields';
    end if;
  end loop;
  if (res->'mine')-array['rank','score','turn','days','used','best','name','dates','played']::text[] <> '{}'::jsonb
     or (res->'ahead')-array['rank','score','turn']::text[] <> '{}'::jsonb
     or position(p1 in res::text)>0 or position(p2 in res::text)>0 or position(p3 in res::text)>0 then
    raise exception 'Unexpected private fields in weekly results';
  end if;
  if (pg_temp.yijing_week(wk,guest) @> '{"count":3,"mine":null,"ahead":null}') is not true then
    raise exception 'History, ordinary adventure or neighboring weeks leaked into rankings';
  end if;

  -- Removing a selected day promotes the fourth-best day. Removing a
  -- participant's only day drops that player and reorders everyone else.
  perform pg_temp.yijing_rank_v2('2024-12-30',p1,null,true);
  res := pg_temp.yijing_week(wk,p1);
  if (res @> '{"mine":{"score":1500,"turn":69,"days":3,"used":3,"best":700}}') is not true
     or res#>'{mine,dates}' is distinct from '["2024-12-31","2025-01-01","2025-01-05"]'::jsonb then
    raise exception 'Withdrawn day still counts or reserve score missing';
  end if;
  perform pg_temp.yijing_rank_v2('2025-01-02',p2,null,true);
  res := pg_temp.yijing_week(wk,p1);
  if (res @> '{"count":2,"mine":{"rank":2,"name":"Nova"},"ahead":{"rank":1,"score":2000,"turn":66}}') is not true
     or res#>>'{leaders,0,name}' is distinct from 'Sky'
     or (pg_temp.yijing_week(wk,p2) @> '{"mine":null,"ahead":null}') is not true then
    raise exception 'Weekly places or duplicated names did not update after withdrawal';
  end if;

  -- The personal place and preceding rival remain available outside the top 30.
  insert into pg_temp.yijing_results
    (board,player,nickname,points,turns,clears,streak,seed,starter)
    select '2025-01-04',lpad(n::text,64,'0'),'Rival'||n,2100+n,50,8,3,20250104,'plain'
    from generate_series(1,30) as t(n);
  res := pg_temp.yijing_week(wk,p1);
  if jsonb_array_length(res->'leaders') is distinct from 30
     or (res @> '{"count":32,"mine":{"rank":32},"ahead":{"rank":31,"score":2000}}') is not true then
    raise exception 'Top 30 cutoff lost the personal weekly standing';
  end if;
end $tests$;
select 'weekly board checks passed' as result;
rollback;
