-- Run as an administrator after all migrations. Clone the empty schema and
-- function bodies into this connection only. No real leaderboard is written.
begin;
create temporary table yijing_results (like public.yijing_results including all) on commit drop;
do $clone$
declare
  f regprocedure;
  definition text;
begin
  if has_function_privilege('anon','public.yijing_rank_v2(text,text,jsonb,boolean)','execute')
     or has_function_privilege('authenticated','public.yijing_rank_v2(text,text,jsonb,boolean)','execute')
     or not has_function_privilege('service_role','public.yijing_rank_v2(text,text,jsonb,boolean)','execute')
  then raise exception 'Unexpected public RPC privileges'; end if;
  foreach f in array array['public.yijing_rank(text,text,jsonb,boolean)'::regprocedure,
                            'public.yijing_rank_v2(text,text,jsonb,boolean)'::regprocedure] loop
    definition := replace(pg_get_functiondef(f),'public.yijing_','pg_temp.yijing_');
    if position('FUNCTION pg_temp.yijing_rank' in definition)=0 or
       position('pg_temp.yijing_results' in definition)=0 or
       position('public.' in definition)>0 then
      raise exception 'Expected a fully isolated copy of %',f;
    end if;
    execute definition;
  end loop;
end $clone$;

-- A different session timezone must not move the submission to a different day.
set local time zone 'Pacific/Honolulu';
do $tests$
declare
  beijing constant date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  today constant text := to_char(beijing,'YYYY-MM-DD');
  board_day constant text := 'day:'||today;
  prior_day constant text := to_char(beijing-1,'YYYY-MM-DD');
  p1 constant text := repeat('a',64);
  p2 constant text := repeat('b',64);
  p3 constant text := repeat('c',64);
  sample constant jsonb := '{"name":"Nova","score":500,"turn":28,"clears":3,"streak":1,"seed":24,"starter":"gold"}';
  challenge constant jsonb := sample||jsonb_build_object('seed',replace(today,'-','')::int,'starter','plain');
  res jsonb;
  day_row jsonb;
  tagged text;
  k int;
begin
  -- Model yesterday and a higher existing lifetime score, as before rollout.
  perform pg_temp.yijing_rank('journey',p1,sample||'{"score":900}'::jsonb,false);
  perform pg_temp.yijing_rank('day:'||prior_day,p1,sample||'{"score":900}'::jsonb,false);
  res := pg_temp.yijing_rank_v2(board_day,p1,null,false);
  if not (res @> '{"count":0,"leaders":[],"mine":null,"previousRank":null,"ahead":null,"changed":false}') then
    raise exception 'Lifetime high was copied into an empty day';
  end if;
  res := pg_temp.yijing_rank_v2('journey',p1,sample,false);
  if not (res @> '{"changed":false,"count":1,"previousRank":1,"mine":{"score":900,"rank":1}}')
     or res#>>'{today,board}' is distinct from board_day
     or not (res->'today' @> '{"changed":true,"count":1,"previousRank":null,"ahead":null,
       "mine":{"rank":1,"baseName":"Nova","name":"Nova","score":500,"turn":28,"seed":24,"starter":"gold","clears":3,"streak":1}}')
  then raise exception 'A lower score must enter the day while keeping the lifetime high'; end if;
  res := pg_temp.yijing_rank_v2('journey',p1,sample,false);
  if not (res @> '{"changed":false,"today":{"changed":false,"count":1,"previousRank":1}}')
  then raise exception 'Repeated submission changed a record'; end if;

  -- Both boards rank independently, including duplicate names and faster ties.
  res := pg_temp.yijing_rank_v2('journey',p2,sample||'{"name":"nova","score":600}'::jsonb,false);
  tagged := res#>>'{today,mine,name}';
  if tagged is null or tagged !~ '^nova#[0-9]{4}$'
     or not (res @> '{"count":2,"mine":{"rank":2},"ahead":{"rank":1,"score":900,"turn":28},
       "today":{"count":2,"mine":{"rank":1},"ahead":null}}')
  then raise exception 'Independent ordering or name collision failed'; end if;
  res := pg_temp.yijing_rank_v2('journey',p1,sample||'{"score":600,"turn":27}'::jsonb,false);
  if not (res @> '{"changed":false,"today":{"changed":true,"previousRank":2,"mine":{"rank":1,"turn":27}}}')
  then raise exception 'Faster tied score did not move from second to first'; end if;
  res := pg_temp.yijing_rank_v2(board_day,p2,null,false);
  if res#>>'{mine,name}' is distinct from tagged
     or not (res @> '{"mine":{"rank":2},"ahead":{"rank":1,"score":600,"turn":27},"previousRank":null}')
     or res::text like '%'||p1||'%' or res::text like '%'||p2||'%'
     or res#>'{leaders,0}' ? 'nickname' or res#>'{leaders,0}' ? 'player'
  then raise exception 'Leaked internal data or bad standings'; end if;

  -- A day: board cannot be targeted for submissions. The challenge must be
  -- played today, using exactly its prescribed opening. Reading old days works.
  foreach day_row in array array[
    pg_temp.yijing_rank_v2(board_day,p1,challenge,false),
    pg_temp.yijing_rank_v2(prior_day,p1,challenge,false),
    pg_temp.yijing_rank_v2(today,p1,challenge||'{"seed":1}'::jsonb,false),
    pg_temp.yijing_rank_v2(today,p1,challenge||'{"starter":"lock"}'::jsonb,false),
    pg_temp.yijing_rank_v2('day:'||to_char(beijing+1,'YYYY-MM-DD'),p1,null,false),
    pg_temp.yijing_rank_v2('day:2001-02-30',p1,null,false)
  ] loop
    if day_row is distinct from '{"error":"day"}'::jsonb then raise exception 'Invalid day accepted'; end if;
  end loop;
  res := pg_temp.yijing_rank_v2('day:'||prior_day,p1,null,false);
  if not (res @> '{"mine":{"score":900},"count":1}') then raise exception 'Past day changed'; end if;
  res := pg_temp.yijing_rank_v2(today,p1,challenge,false);
  if not (res @> '{"count":1,"mine":{"score":500,"starter":"plain"}}') or res ? 'today'
  then raise exception 'Challenge was not isolated'; end if;
  res := pg_temp.yijing_rank_v2(board_day,p1,null,true);
  if not (res @> '{"count":1,"changed":true,"mine":null,"previousRank":1,"ahead":null}')
     or pg_temp.yijing_rank_v2('journey',p1,null,false)#>>'{mine,score}' is distinct from '900'
     or pg_temp.yijing_rank_v2(today,p1,null,false)#>>'{mine,score}' is distinct from '500'
  then raise exception 'Withdrawal affected another board'; end if;

  -- More than 30 players. The preceding rank and count must not depend on
  -- which rows happen to fit into the public top 30.
  for k in 1..32 loop
    perform pg_temp.yijing_rank_v2('journey',lpad(k::text,64,'0'),
      sample||jsonb_build_object('name','Test'||k,'score',1000+k),false);
  end loop;
  res := pg_temp.yijing_rank_v2(board_day,p2,null,false);
  if jsonb_array_length(res->'leaders') is distinct from 30
     or not (res @> '{"count":33,"mine":{"rank":33},"ahead":{"rank":32,"score":1001,"turn":28}}')
  then raise exception 'Positions beyond the public cutoff were lost'; end if;

  -- Fail only the second write and catch the error in this subtransaction.
  -- The first write must not remain, even before the outer test rollback.
  alter table pg_temp.yijing_results add constraint fail_day_for_test
    check (board='journey' or player<>repeat('c',64));
  begin
    perform pg_temp.yijing_rank_v2('journey',p3,sample,false);
    raise exception 'Missing write to the daily board';
  exception when check_violation then null;
  end;
  if exists (select from pg_temp.yijing_results where player=p3) then
    raise exception 'Non-atomic submission';
  end if;
end $tests$;
select 'daily board checks passed' as result;
rollback;
