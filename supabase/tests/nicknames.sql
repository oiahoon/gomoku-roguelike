-- Run in PostgreSQL after both migrations, as an administrator or service_role.
-- Invalid calendar dates are intentional: these boards cannot be public games.
begin;
do $tests$
declare
  a constant text := '2099-02-30';
  b constant text := '2099-02-31';
  p1 constant text := repeat('a',64);
  p2 constant text := repeat('b',64);
  p3 constant text := repeat('c',64);
  entry constant jsonb := '{"name":"Joey","score":100,"turn":20,"clears":1,"streak":1,"seed":2,"starter":"plain"}';
  result jsonb;
  numbered text;
  n int;
begin
  if exists (select from public.yijing_results where board in (a,b)) then
    raise exception 'Test board not empty';
  end if;
  result := public.yijing_rank(a,p1,entry,false);
  if (result#>>'{mine,name}') is distinct from 'Joey' or
     (result#>>'{leaders,0,name}') is distinct from 'Joey'
  then raise exception 'First player needs a plain name'; end if;

  result := public.yijing_rank(a,p2,entry||'{"name":"joey","score":200}'::jsonb,false);
  numbered := result#>>'{mine,name}';
  if numbered is null or numbered !~ '^joey#[0-9]{4}$' or
     (result#>>'{mine,baseName}') is distinct from 'joey' or
     (result#>>'{leaders,0,name}') is distinct from numbered or
     (result#>>'{leaders,1,name}') is distinct from 'Joey' or
     (result#>>'{mine,rank}') is distinct from '1'
  then raise exception 'Same-board collision was not resolved'; end if;

  result := public.yijing_rank(a,p2,entry||'{"name":"NewName"}'::jsonb,false);
  if result->>'changed' is distinct from 'false' or
     (result#>>'{mine,name}') is distinct from numbered or
     (result#>>'{mine,score}') is distinct from '200'
  then raise exception 'An inferior score changed the stored name or score'; end if;

  result := public.yijing_rank(b,p2,entry,false);
  if (result#>>'{mine,name}') is distinct from 'Joey'
  then raise exception 'A different board inherited the suffix'; end if;

  result := public.yijing_rank(a,p1,null,true);
  if result->>'changed' is distinct from 'true' or result->'mine' is distinct from 'null'::jsonb
  then raise exception 'Withdrawal failed'; end if;
  result := public.yijing_rank(a,p2,entry||'{"name":"joey","score":300}'::jsonb,false);
  if result->>'changed' is distinct from 'true' or (result#>>'{mine,name}') is distinct from numbered
  then raise exception 'The tag changed when a higher score was posted'; end if;
  result := public.yijing_rank(a,p3,entry,false);
  if (result#>>'{mine,name}') is distinct from 'Joey'
  then raise exception 'The plain name was not released'; end if;
  result := public.yijing_rank(a,p2,entry||'{"name":"JOEY","score":300,"turn":19}'::jsonb,false);
  if result->>'changed' is distinct from 'true' or
     (result#>>'{mine,name}') is distinct from upper(numbered)
  then raise exception 'Faster tie or case-only rename broke tag stability'; end if;
  result := public.yijing_rank(a,p2,entry||'{"name":"Nova","score":400}'::jsonb,false);
  if (result#>>'{mine,name}') is distinct from 'Nova'
  then raise exception 'A new base inherited a stale suffix'; end if;

  -- A full-length base fits even when the display name needs a tag.
  for n in 1..40 loop
    result := public.yijing_rank(b,lpad(n::text,64,'0'),
      entry||jsonb_build_object('name',repeat('弈',12),'score',n+200),false);
  end loop;
  if (select count(distinct (nickname||name_suffix)) from public.yijing_results where board=b)<>41 or
     jsonb_array_length(result->'leaders')<>30 or
     char_length(result#>>'{mine,name}')<>17 or char_length(result#>>'{mine,baseName}')<>12
  then raise exception 'Long name or beyond-top-30 collision failed'; end if;
  result := public.yijing_rank(b,p3,entry,false);
  if (result#>>'{mine,name}') !~ '^Joey#[0-9]{4}$'
  then raise exception 'Name outside the first 30 rows was ignored'; end if;
  if public.yijing_rank(b,p3,null,false) -> 'mine' is distinct from result -> 'mine'
  then raise exception 'List did not return the stored tag'; end if;

  begin
    update public.yijing_results set name_suffix='' where board=b and player=p3;
    raise exception 'The unique index allowed an exact duplicate';
  exception when unique_violation then null;
  end;
  begin
    perform public.yijing_rank(a,p1,entry||'{"name":"Joey#1234"}'::jsonb,false);
    raise exception 'A player supplied a reserved tag';
  exception when check_violation then null;
  end;
end $tests$;
select 'nickname checks passed' as result;
rollback;
