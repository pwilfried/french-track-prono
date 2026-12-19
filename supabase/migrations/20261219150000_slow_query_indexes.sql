-- #1859: the indexes and query changes the slow-query report asks for (docs/performance.md,
-- « Index et requêtes (#1859) »). Source: the pre-production measurement of 19 Dec. 2026 (run
-- 50539180202: Supabase advisors and the 15 costliest statements of pg_stat_statements).
-- Times: `explain analyze`, best of 3, on the local seed with the year of history
-- (supabase/preprod/demo.sql + history.sql) plus 5 000 fictional players playing about 20 % of
-- the scored finals (about 73 000 predictions and points, as the pre-production volume load).
--
-- The indexes the advisors flag as unused are listed in docs/performance.md, not dropped (the
-- owner decides); none of them is added here.

-- 1. Admin log (/admin/journal: admin_actions ordered by `at desc`, limit 50; 404 ms on average in
--    pre-production). Without an index on `at`, every line is read and sorted, and is_admin() runs
--    once per line through the RLS policy. 30 000 lines, as an admin: 263 ms → 0.9 ms.
create index if not exists admin_actions_at_idx on admin_actions (at desc);

-- The same policy, is_admin() evaluated once per statement instead of once per line (advisor
-- auth_rls_initplan): 0.9 ms → 0.8 ms with the index; without it, a non-admin walks the whole log.
alter policy admin_read on admin_actions using ((select is_admin()));

-- 2. Points of a competition (competition ranking, league ranking: score_events by competition
--    with the player and the event; 132 ms on average in pre-production). The read_all and
--    admin_write policies called auth.uid() and is_admin() for each line (advisor
--    auth_rls_initplan). Same rules, each evaluated once per statement; private.is_blocked() still
--    runs per line, only when the line is neither mine nor read by an admin.
--    12 224 lines of one competition, as a player: 250 ms → 148 ms (the RLS filter alone:
--    158 ms → 55 ms).
alter policy read_all on score_events
  using (user_id = (select auth.uid()) or (select is_admin()) or not private.is_blocked(user_id));
alter policy admin_write on score_events
  using ((select is_admin())) with check ((select is_admin()));

-- 3. Deleting an event (a competition deleted by an admin or by the e2e cleanup, up to 1.5 s in
--    pre-production): the cascade of score_events_event_id_fkey reads score_events by event_id,
--    which the partial index (where source = 'prediction') cannot serve. A full index serves the
--    cascade and the reads by event of the prediction points (every line is a prediction today).
--    One competition of 12 events and 12 224 points: cascade 47 ms → 1.5 ms (delete 185 → 135 ms).
create index if not exists score_events_event_id_idx on score_events (event_id);
drop index if exists score_events_event_prediction_idx;

-- 4. private.reminder_due() (the push-notifications job, every minute: the costliest statement of
--    pre-production, 342 ms on average). On an evening whose finals are all scored, the recap of
--    private.prediction_reminder_due() ranked the whole competition once per player, ranked the
--    main league once per player and counted the members of each league once per line. With
--    4 834 players due a recap (a device each): 19.2 s → 0.47 s, the same rows (compared with
--    `except` both ways on the payloads). Ranks are now computed once per competition and once per
--    league and evening; the rules are those of 20261123130000_recap_main_league.sql, unchanged.
create or replace function private.prediction_reminder_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening text, payload jsonb, devices jsonb)
language sql stable security definer set search_path = public as $$
  with players as (
    -- Not blocked, with a device, outside their quiet hours.
    select p.id as user_id,
      coalesce(r.forgotten, true) as forgotten,
      coalesce(r.evening_results, true) as evening_results,
      coalesce(r.lead_minutes, 60) as lead_minutes
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
      and not private.is_quiet(p_now, coalesce(r.quiet_from, 23), coalesce(r.quiet_to, 8))
  ),
  missing as (
    -- Predictable finals locking within the lead, without the player's podium, in a competition
    -- they play or one of their leagues counts, on an evening not reminded yet.
    select pl.user_id, e.slug, e.discipline, e.gender, e.lock_at,
      (e.lock_at at time zone 'Europe/Paris')::date as evening
    from players pl
    join events e on e.lock_at > p_now
                 and e.lock_at <= p_now + make_interval(mins => pl.lead_minutes)
    where pl.forgotten
      and is_predictable(e.id)
      and (exists (select 1 from predictions p
                   where p.user_id = pl.user_id and p.competition_id = e.competition_id)
           or exists (select 1 from league_members lm
                      join league_competitions lc on lc.league_id = lm.league_id
                      where lm.user_id = pl.user_id and lc.competition_id = e.competition_id))
      and not exists (select 1 from predictions p where p.user_id = pl.user_id and p.event_id = e.id)
      and not exists (select 1 from reminder_log l
                      where l.user_id = pl.user_id and l.kind = 'forgotten'
                        and l.evening = (e.lock_at at time zone 'Europe/Paris')::date)
  ),
  forgotten as (
    -- One message for all of them; the first evening only if the window spans two.
    select distinct on (g.user_id) g.user_id, g.evening, g.payload
    from (
      select m.user_id, m.evening,
        jsonb_build_object('events', jsonb_agg(jsonb_build_object(
          'slug', m.slug, 'discipline', m.discipline, 'gender', m.gender, 'lock_at', m.lock_at)
          order by m.lock_at, m.slug)) as payload
      from missing m
      group by m.user_id, m.evening
    ) g
    order by g.user_id, g.evening
  ),
  evening_predictions as (
    -- The finals the player predicted on the last evenings, with their points once computed.
    select pl.user_id, (e.starts_at at time zone 'Europe/Paris')::date as evening,
      e.competition_id, e.starts_at, se.points, se.created_at as scored_at
    from players pl
    join predictions pr on pr.user_id = pl.user_id
    join events e on e.id = pr.event_id
    left join score_events se
      on se.user_id = pl.user_id and se.event_id = e.id and se.source = 'prediction'
    where pl.evening_results
      and (e.starts_at at time zone 'Europe/Paris')::date
          >= (p_now at time zone 'Europe/Paris')::date - 2
      and e.starts_at <= p_now + interval '2 days'
  ),
  recap as (
    -- Every final of the evening has its points, the last ones computed less than 24 hours ago.
    select ep.user_id, ep.evening, sum(ep.points)::int as points, count(*)::int as finals,
      (array_agg(ep.competition_id order by ep.starts_at desc))[1] as competition_id
    from evening_predictions ep
    where not exists (select 1 from reminder_log l
                      where l.user_id = ep.user_id and l.kind = 'recap' and l.evening = ep.evening)
    group by ep.user_id, ep.evening
    having bool_and(ep.points is not null) and max(ep.scored_at) > p_now - interval '24 hours'
  ),
  league_scores as (
    -- What counts in a league on the last evenings, for each member: the predictions they added
    -- to it, with their points (joker included), on events locked after they joined.
    select lp.league_id, lp.user_id, (e.starts_at at time zone 'Europe/Paris')::date as evening,
      e.slug, e.starts_at, coalesce((s.detail -> 'jokers' ->> jp.kind)::int, s.points) as points
    from league_predictions lp
    join league_members m on m.league_id = lp.league_id and m.user_id = lp.user_id
    join profiles p on p.id = lp.user_id and p.blocked_at is null
    join events e on e.id = lp.event_id and e.lock_at >= m.joined_at
    join league_competitions lc on lc.league_id = lp.league_id
                               and lc.competition_id = e.competition_id
    join score_events s on s.user_id = lp.user_id and s.event_id = lp.event_id
                       and s.source = 'prediction'
    left join league_joker_plays jp on jp.league_id = lp.league_id and jp.user_id = lp.user_id
                                   and jp.event_id = lp.event_id
    where (e.starts_at at time zone 'Europe/Paris')::date
          >= (p_now at time zone 'Europe/Paris')::date - 2
      and e.starts_at <= p_now + interval '2 days'
  ),
  league_sizes as (
    -- Members of each league a final of the evening was added to, counted once (#1859).
    select x.league_id, count(*) as members
    from league_members x
    where x.league_id in (select ls.league_id from league_scores ls)
    group by x.league_id
  ),
  main_league as (
    -- The league with the most members among those the player added a final of the evening to,
    -- the oldest on a tie, with the last of those finals.
    select distinct on (r.user_id, r.evening) r.user_id, r.evening, l.id, l.name, ls.slug
    from recap r
    join league_scores ls on ls.user_id = r.user_id and ls.evening = r.evening
    join leagues l on l.id = ls.league_id
    join league_sizes sz on sz.league_id = l.id
    order by r.user_id, r.evening, sz.members desc, l.created_at, l.id,
      ls.starts_at desc, ls.slug desc
  ),
  league_evening_ranks as (
    -- Each member's place in a main league on the evening, among the members who scored there:
    -- ranked once per league and evening, not once per player (#1859).
    select y.league_id, y.evening, y.user_id,
      (rank() over (partition by y.league_id, y.evening order by y.points desc))::int as rank,
      (count(*) over (partition by y.league_id, y.evening))::int as players
    from (select ls.league_id, ls.evening, ls.user_id, sum(ls.points) as points
          from league_scores ls
          where (ls.league_id, ls.evening) in (select ml.id, ml.evening from main_league ml)
          group by ls.league_id, ls.evening, ls.user_id) y
  ),
  league_ranks as (
    -- The player's place in their main league on the evening.
    select ml.user_id, ml.evening, x.rank, x.players
    from main_league ml
    join league_evening_ranks x
      on x.league_id = ml.id and x.evening = ml.evening and x.user_id = ml.user_id
  ),
  competition_ranks as (
    -- Each player's place in the competition of a recap, among the players who scored there
    -- (blocked ones left out): ranked once per competition, not once per player (#1859).
    select se.competition_id, se.user_id,
      (rank() over (partition by se.competition_id order by sum(se.points) desc))::int as rank,
      (count(*) over (partition by se.competition_id))::int as players
    from score_events se
    join profiles p on p.id = se.user_id
    where se.competition_id in (select r.competition_id from recap r) and p.blocked_at is null
    group by se.competition_id, se.user_id
  ),
  due as (
    select f.user_id, 'forgotten'::text as kind, f.evening, f.payload from forgotten f
    union all
    select r.user_id, 'recap', r.evening,
      jsonb_build_object('points', r.points, 'finals', r.finals, 'competition_slug', c.slug,
                         'competition_name', c.name, 'rank', rk.rank, 'players', rk.players,
                         'league_id', ml.id, 'league_name', ml.name, 'league_event_slug', ml.slug,
                         'league_rank', lr.rank, 'league_players', lr.players)
    from recap r
    join competitions c on c.id = r.competition_id
    left join main_league ml on ml.user_id = r.user_id and ml.evening = r.evening
    left join league_ranks lr on lr.user_id = r.user_id and lr.evening = r.evening
    left join competition_ranks rk
      on rk.competition_id = r.competition_id and rk.user_id = r.user_id
  )
  select d.user_id, d.kind, d.evening::text, d.payload,
    (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
     from push_subscriptions s where s.user_id = d.user_id)
  from due d
  order by d.user_id, d.kind, d.evening
$$;

revoke execute on function private.prediction_reminder_due(timestamptz) from public, anon, authenticated;
