-- #2123: private.trash_talk_due() read every league (league_predictions, score_events) on each
-- run of the cron, then kept the players to notify at the very end: 46 % of the pre-production
-- database time, for nothing sent. Same messages as in 20261122160000_trash_talk.sql; it now starts
-- from the players to notify (not blocked, with a device, « Chambrage » on, outside their quiet
-- hours), keeps only their leagues and the finished evenings of the last days one of them has not
-- had yet (reminder_log), and only then reads the points. The ranking of a kept league is still
-- computed on all its members. No player to notify, or no such evening: no read of score_events
-- for the points nor of league_predictions. The steps are materialized so that a wrong estimate of
-- the players (a CTE of a few rows) never replays the ranking once per player.
-- Local seed with the year of history, every event of the history moved to the last two evenings
-- (30 leagues to rank), explain analyze of the call: nobody to notify 22 → 20 ms; 2 players
-- 380 → 32 ms; all 324 players 395 → 290 ms; the same rows (`except` both ways).

create or replace function private.trash_talk_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  with players as materialized (
    -- Not blocked, with a device, the family on, outside their quiet hours.
    select p.id as user_id
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and coalesce(r.trash_talk, true)
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
      and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
  ),
  leagues_to_notify as materialized (
    -- The leagues of at least one player to notify: no other league is read.
    select distinct m.league_id
    from league_members m
    join players pl on pl.user_id = m.user_id
  ),
  recent as materialized (
    -- The events of the last three Paris days in the competitions of those leagues (the bounds on
    -- starts_at, a little wider, let the index on it work).
    select lc.league_id, e.id as event_id, e.status,
      (e.starts_at at time zone 'Europe/Paris')::date as evening
    from leagues_to_notify ln
    join league_competitions lc on lc.league_id = ln.league_id
    join events e on e.competition_id = lc.competition_id
    where e.starts_at >= p_now - interval '4 days'
      and e.starts_at < p_now + interval '2 days'
      and (e.starts_at at time zone 'Europe/Paris')::date
          between (p_now at time zone 'Europe/Paris')::date - 2
              and (p_now at time zone 'Europe/Paris')::date
  ),
  finished as materialized (
    -- The evenings whose events are all finished, with a member to notify who has not had their
    -- chambrage of that evening yet.
    select r.league_id, r.evening
    from recent r
    group by 1, 2
    having bool_and(r.status = 'finished')
       and exists (select 1 from league_members m
                   join players pl on pl.user_id = m.user_id
                   where m.league_id = r.league_id
                     and not exists (select 1 from reminder_log g
                                     where g.user_id = m.user_id and g.kind = 'trash_talk'
                                       and g.evening = r.evening))
  ),
  scored as materialized (
    -- The time of the last points of each event of those evenings, read once per event.
    select se.event_id, max(se.created_at) as scored_at
    from (select distinct r.event_id from recent r
          join finished f on f.league_id = r.league_id and f.evening = r.evening) fe
    join score_events se on se.event_id = fe.event_id and se.source = 'prediction'
    group by se.event_id
  ),
  league_evenings as materialized (
    -- Of those, the evenings whose last points were computed less than 24 hours ago.
    select f.league_id, f.evening
    from finished f
    join recent r on r.league_id = f.league_id and r.evening = f.evening
    join scored s on s.event_id = r.event_id
    group by f.league_id, f.evening
    having max(s.scored_at) > p_now - interval '24 hours' and max(s.scored_at) <= p_now
  ),
  kept as materialized (
    -- The leagues left to rank: only theirs are read in league_predictions and score_events.
    select distinct le.league_id from league_evenings le
  ),
  counted as materialized (
    -- What counts in the league for each member and evening: the predictions they added to it,
    -- with their points (joker included); only in the leagues kept.
    select lp.league_id, lp.user_id, (e.starts_at at time zone 'Europe/Paris')::date as evening,
      sum(coalesce((s.detail -> 'jokers' ->> jp.kind)::int, s.points)) as points,
      count(*) as finals
    from kept k
    join league_predictions lp on lp.league_id = k.league_id
    join league_members m on m.league_id = lp.league_id and m.user_id = lp.user_id
    join events e on e.id = lp.event_id and e.lock_at >= m.joined_at
    join league_competitions lc on lc.league_id = lp.league_id
                               and lc.competition_id = e.competition_id
    join score_events s on s.user_id = lp.user_id and s.event_id = lp.event_id
                       and s.source = 'prediction'
    left join league_joker_plays jp on jp.league_id = lp.league_id and jp.user_id = lp.user_id
                                   and jp.event_id = lp.event_id
    group by 1, 2, 3
  ),
  standings as (
    -- Each member's points before and after the evening, and whether they played it.
    select le.league_id, le.evening, m.user_id,
      coalesce(sum(c.points) filter (where c.evening < le.evening), 0) as before,
      coalesce(sum(c.points) filter (where c.evening <= le.evening), 0) as after,
      coalesce(sum(c.finals) filter (where c.evening = le.evening), 0) > 0 as played
    from league_evenings le
    join league_members m on m.league_id = le.league_id
    join profiles p on p.id = m.user_id and p.blocked_at is null
    left join counted c on c.league_id = m.league_id and c.user_id = m.user_id
    group by le.league_id, le.evening, m.user_id
  ),
  ranked as (
    select s.*, s.after - s.before as tonight,
      (rank() over (partition by s.league_id, s.evening order by s.after desc))::int as rank,
      (count(*) over (partition by s.league_id, s.evening))::int as players
    from standings s
  ),
  passes as (
    -- 1: someone behind me is now ahead; 2: I passed someone ahead of me. The best placed now.
    select distinct on (me.league_id, me.evening, me.user_id, x.kind)
      me.league_id, me.evening, me.user_id, x.kind, x.priority, o.user_id as other_id,
      null::uuid as event_id, me.rank, me.players
    from ranked me
    join ranked o on o.league_id = me.league_id and o.evening = me.evening
                 and o.user_id <> me.user_id
    cross join lateral (
      select 'overtaken'::text as kind, 1 as priority
      where o.before < me.before and o.after > me.after
      union all
      select 'overtook', 2 where me.before < o.before and me.after > o.after
    ) x
    order by me.league_id, me.evening, me.user_id, x.kind, o.after desc, o.user_id
  ),
  bottom as (
    -- 3: strictly last with 0 pt on the finals I added, while every other member scored.
    select me.league_id, me.evening, me.user_id, 'last'::text as kind, 3 as priority,
      null::uuid as other_id, null::uuid as event_id, me.rank, me.players
    from ranked me
    where me.players >= 2 and me.played and me.tonight = 0
      and not exists (select 1 from ranked o
                      where o.league_id = me.league_id and o.evening = me.evening
                        and o.user_id <> me.user_id
                        and (o.tonight <= 0 or o.after <= me.after))
  ),
  winners as (
    -- Who found the winner of each final of the evening, among the members who added it.
    select le.league_id, le.evening, e.id as event_id, lp.user_id,
      exists (select 1 from results r
              where r.event_id = e.id and r.rank = 1 and r.athlete_id = pr.p1) as found
    from league_evenings le
    join league_competitions lc on lc.league_id = le.league_id
    join events e on e.competition_id = lc.competition_id and e.round = 'final'
                 and (e.starts_at at time zone 'Europe/Paris')::date = le.evening
    join league_predictions lp on lp.league_id = le.league_id and lp.event_id = e.id
    join predictions pr on pr.user_id = lp.user_id and pr.event_id = e.id
    join profiles p on p.id = lp.user_id and p.blocked_at is null
  ),
  tallies as (
    select w.*,
      (count(*) over (partition by w.league_id, w.event_id))::int as voters,
      (count(*) filter (where w.found) over (partition by w.league_id, w.event_id))::int as finders
    from winners w
  ),
  lone as (
    -- 4: the only one to miss it; 5: the only one to find it; two others at least.
    select t.league_id, t.evening, t.user_id,
      case when t.found then 'lone_find' else 'lone_miss' end as kind,
      case when t.found then 5 else 4 end as priority,
      null::uuid as other_id, t.event_id, r.rank, r.players
    from tallies t
    join ranked r on r.league_id = t.league_id and r.evening = t.evening and r.user_id = t.user_id
    where t.voters >= 3
      and ((not t.found and t.finders = t.voters - 1) or (t.found and t.finders = 1))
  ),
  candidates as materialized (
    -- Computed once, whatever the plan of the join with the players below.
    select * from passes union all select * from bottom union all select * from lone
  ),
  chosen as (
    -- The strongest one of the evening, over all my leagues.
    select distinct on (c.user_id, c.evening) c.*
    from candidates c
    join players pl on pl.user_id = c.user_id
    where c.players >= 2
    order by c.user_id, c.evening, c.priority, c.league_id, c.event_id
  )
  select c.user_id, 'trash_talk'::text, c.evening, ''::text,
    jsonb_strip_nulls(jsonb_build_object(
      'trigger', c.kind, 'league_id', c.league_id, 'league_name', l.name,
      'rank', c.rank, 'players', c.players, 'other', o.pseudo,
      'event', case when e.id is not null then jsonb_build_object(
                 'slug', e.slug, 'discipline', e.discipline, 'gender', e.gender) end))
  from chosen c
  join leagues l on l.id = c.league_id
  left join profiles o on o.id = c.other_id
  left join events e on e.id = c.event_id
  where not exists (select 1 from reminder_log g
                    where g.user_id = c.user_id and g.kind = 'trash_talk' and g.evening = c.evening)
$$;
revoke execute on function private.trash_talk_due(timestamptz) from public, anon, authenticated;
