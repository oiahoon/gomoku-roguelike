-- One read, no separate weekly submissions or materialized scores. Removing a
-- daily record also removes it from this calculation, including for past weeks.
create or replace function public.yijing_week(b text, p text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  today constant date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  monday date;
  answer jsonb;
begin
  if b is null or b !~ '^week:20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then
    return jsonb_build_object('error','day');
  end if;
  begin
    monday := substring(b from 6)::date;
  exception when datetime_field_overflow or invalid_datetime_format then
    return jsonb_build_object('error','day');
  end;
  if monday>today or extract(isodow from monday)<>1 then
    return jsonb_build_object('error','day');
  end if;

  -- Only exact challenge dates qualify. The (board, player) primary key
  -- already limits each browser to its best score on any given day.
  with daily as (
    select r.player, r.board, r.nickname, r.name_suffix, r.points, r.turns, r.scored_at,
           row_number() over (partition by r.player
             order by r.points desc, r.turns, r.scored_at, r.board) as choice
    from generate_series(0, least(6,today-monday)) as calendar(n)
    join public.yijing_results r on r.board=to_char(monday+calendar.n,'YYYY-MM-DD')
  ), totals as (
    select player, (array_agg(nickname order by board desc))[1] as nickname,
           (array_agg(name_suffix order by board desc))[1] as suffix,
           (array_agg(scored_at order by board desc))[1] as latest,
           sum(points) filter (where choice<=3) as score,
           sum(turns) filter (where choice<=3) as turn,
           max(scored_at) filter (where choice<=3) as achieved,
           count(*) as days, least(count(*),3) as used, max(points) as best,
           array_agg(board order by board) filter (where choice<=3 and player=p) as dates,
           array_agg(board order by board) filter (where player=p) as played
    from daily group by player
  ), positions as (
    select *, row_number() over (order by score desc, turn, achieved, player) as rank,
           row_number() over (partition by lower(nickname), suffix order by latest, player) as claim,
           row_number() over (partition by lower(nickname) order by latest, player) as serial_no
    from totals
  ), ranked as (
    -- Keep the latest public name, including any daily tag. When that exact
    -- name collides across days, reserve a 5+ digit zero-prefixed tag for
    -- the additional claimants. Daily allocation never uses this namespace.
    select player, dates, played, rank, score, turn,
      jsonb_build_object('rank',rank,'score',score,'turn',turn,'days',days,'used',used,'best',best,
        'name',nickname||case when claim=1 and suffix !~ '^#0[0-9]{4,}$' then suffix
                             else '#0'||(1000+serial_no)::text end) as info
    from positions
  ), me as (
    select * from ranked where player=p
  )
  select jsonb_build_object(
    'board',b, 'count',(select count(*) from ranked), 'changed',false, 'previousRank',null,
    'leaders',coalesce((select jsonb_agg(info order by rank) from ranked where rank<=30),'[]'::jsonb),
    'mine',(select info||jsonb_build_object('dates',dates,'played',played) from me),
    'ahead',(select jsonb_build_object('rank',r.rank,'score',r.score,'turn',r.turn)
             from ranked r join me m on r.rank=m.rank-1)
  ) into answer;
  return answer;
end $$;

revoke execute on function public.yijing_week(text,text) from public,anon,authenticated;
grant execute on function public.yijing_week(text,text) to service_role;
