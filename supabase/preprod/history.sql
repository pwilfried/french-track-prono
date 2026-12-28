-- Pre-production history (#1400): a year of invented play behind the demo set, so that the
-- pre-production looks like the production after a year, not like a new app. Loaded by
-- preprod.yml right after demo.sql (ci/preprod/load-sql.sh) and by the e2e job of the CI
-- (ci/e2e-load-history.sh). Never in production, never read from production: everything here is
-- invented (players in @example.test, clubs, leagues), the competitions only look like real ones.
--
--   * 300 players hist-001..300@example.test (no password), 12 invented clubs;
--   * the two previous athletics seasons (N-1 and N-2, whatever the day of the load, see
--     season_of): per season 4 finished competitions (« historique » in their name) of 6 finals
--     with results, the predictions of about 60 % of the players and their points;
--   * 30 prediction leagues of 3 to 200 players, 6 of them closed on N-1 (#1201, their seasons
--     frozen), one public league of 200;
--   * nothing in the current season (it stays the one of demo.sql); no trophy nor badge: the daily
--     task awards them (#1134); no family chosen by the players yet (#1342 does not exist).
--
-- Set-based and deterministic: a few insert … select over generate_series, the « chance » comes
-- from hashtext, no loop, no random(). Needs demo.sql loaded first (its invented athletes run
-- the finals).
-- Idempotent and kept: fixed keys (slug, uuid), written only when missing; a second load adds
-- nothing and deletes nothing (that is what used up the free database in November, #743). Rows
-- that depend on the date of the load (the competitions of the two previous seasons) are only
-- added when a new season has come; a closed league is never written again.
begin;

discard temp;

-- Fixed ids: players 00000000-0000-4000-9c00-0000000000NN, clubs …9d00…, leagues …9e00….
create or replace function pg_temp.hist_id(prefix text, n bigint) returns uuid
language sql immutable as $$
  select ('00000000-0000-4000-' || prefix || '-' || lpad(n::text, 12, '0'))::uuid
$$;

-- First day of an athletics season (the cutover of the previous year).
create or replace function pg_temp.hist_start(p_season int) returns date
language sql stable as $$
  select make_date(p_season - 1, s.cutover_month, s.cutover_day) from season_settings s
$$;

-- A mark as the app writes it (same as demo.sql).
create or replace function pg_temp.hist_mark(v numeric, step numeric) returns text
language sql immutable as $$
  select case when step > 0 and v >= 60
              then floor(v / 60)::int || ':' || to_char(round(v - 60 * floor(v / 60), 2), 'FM00.00')
              else to_char(round(v, 2), 'FM990.00') end
$$;

create temp table hist_seasons (s int primary key) on commit drop;
insert into hist_seasons
select season_of((now() at time zone 'Europe/Paris')::date) - i from generate_series(1, 2) i;

-- The 14 disciplines of demo.sql (same bases): the mark of the best athlete and the gap per rank.
create temp table hist_disc (
  n int primary key, gender char(1), key text, discipline text, base numeric, step numeric
) on commit drop;
insert into hist_disc values
  (1, 'F', '100m', '100 m', 10.86, 0.06),          (2, 'M', '100m', '100 m', 9.83, 0.05),
  (3, 'F', 'hurdles', '100 m haies', 12.32, 0.08), (4, 'M', 'hurdles', '110 m haies', 12.95, 0.07),
  (5, 'F', '1500m', '1500 m', 234.5, 1.5),         (6, 'M', '1500m', '1500 m', 208.3, 1.2),
  (7, 'F', '5000m', '5000 m', 864, 6),             (8, 'M', '5000m', '5000 m', 767, 5),
  (9, 'F', 'long-jump', 'Saut en longueur', 7.10, -0.08),
  (10, 'M', 'long-jump', 'Saut en longueur', 8.43, -0.08),
  (11, 'F', 'pole-vault', 'Saut à la perche', 4.92, -0.07),
  (12, 'M', 'pole-vault', 'Saut à la perche', 6.13, -0.08),
  (13, 'F', 'javelin', 'Javelot', 68.1, -1.6),     (14, 'M', 'javelin', 'Javelot', 90.8, -1.8);

-- The athletes of demo.sql, by discipline and rank (1 = strongest).
create temp table hist_athletes on commit drop as
select a.id, d.n as disc, substring(a.slug from '-([0-9]+)$')::int as r, d.base, d.step
from athletes a
join hist_disc d on a.slug like 'demo-' || lower(d.gender) || '-' || d.key || '-%'
where a.slug ~ ('^demo-' || lower(d.gender) || '-' || d.key || '-[0-9]+$');

-- ---------- Competitions and events ----------
create temp table hist_competitions on commit drop as
select h.s, k, 'hist-' || h.s || '-' || k as slug,
       'Meeting historique ' || (h.s - 1) || '-' || right(h.s::text, 2) || ' n°' || k as name,
       (array['Lyon', 'Bordeaux', 'Lille', 'Nantes'])[k] as city,
       (array['diamond-league', 'championnat', 'world-indoor-tour-gold', 'diamond-league'])[k] as level,
       case when k = 2 then 'france' else 'international' end as scope,
       case when k = 3 then 'indoor' else 'outdoor' end as venue,
       pg_temp.hist_start(h.s) + (array[15, 90, 170, 250])[k] as starts_on
from hist_seasons h cross join generate_series(1, 4) k;

insert into competitions (slug, name, city, country_code, starts_on, ends_on, level, status, scope, venue)
select slug, name, city, 'FRA', starts_on, starts_on + 1, level, 'finished', scope, venue
from hist_competitions
on conflict (slug) do nothing;

-- Events are written open (a year ahead) so that the predictions pass the locks, then get their
-- real dates; only the events created by this load are touched.
create temp table hist_new_events on commit drop as
with ins as (
  insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, is_featured)
  select c.id, k.slug || '-' || lower(d.gender) || '-' || d.key, d.discipline, d.gender,
         now() + interval '400 days', now() + interval '400 days', i = 0
  from hist_competitions k
  join competitions c on c.slug = k.slug
  cross join generate_series(0, 5) i
  join hist_disc d on d.n = (k.k * 5 + i * 2) % 14 + 1
  on conflict do nothing
  returning id, competition_id, slug
)
select ins.id, ins.slug, ins.competition_id, k.s, k.k, k.starts_on
from ins join competitions c on c.id = ins.competition_id
join hist_competitions k on k.slug = c.slug;

-- Day and hour of each new event: two days, three finals each.
create temp table hist_event_times on commit drop as
select id, ((starts_on + ((o - 1) / 3)::int) + time '18:00' + ((o - 1) % 3) * interval '45 minutes')
         at time zone 'Europe/Paris' as at
from (select n.id, n.starts_on,
             row_number() over (partition by n.competition_id order by n.slug) as o
      from hist_new_events n) t;

create temp table hist_start_lists on commit drop as
select n.id as event_id, d.n as disc, array_agg(a.id order by a.r) as s
from hist_new_events n
join events ev on ev.id = n.id
join hist_disc d on d.discipline = ev.discipline and d.gender = ev.gender
join hist_athletes a on a.disc = d.n
group by n.id, d.n;

insert into entries (event_id, athlete_id, season_best)
select n.id, a.id, pg_temp.hist_mark(a.base + a.step * (a.r + 0.4), a.step)
from hist_new_events n
join hist_start_lists l on l.event_id = n.id
join hist_athletes a on a.disc = l.disc
on conflict do nothing;

-- ---------- Clubs and players ----------
insert into clubs (id, name, city, department, source, validated)
select pg_temp.hist_id('9d00', n), 'Athlé Club historique ' || n, c, '', 'player', true
from unnest(array['Albi', 'Brest', 'Caen', 'Dijon', 'Évreux', 'Foix', 'Gap', 'Laval', 'Metz',
                  'Nîmes', 'Orléans', 'Pau']) with ordinality as t(c, n)
on conflict (id) do nothing;

create temp table hist_players on commit drop as
select n, pg_temp.hist_id('9c00', n) as id,
       (array['Rapide', 'Souple', 'Vaillant', 'Agile', 'Tenace', 'Fougueux', 'Serein', 'Malin',
              'Brave', 'Vif'])[n % 10 + 1] || ' '
       || (array['Cheval', 'Faucon', 'Lynx', 'Renard', 'Cerf', 'Aigle', 'Loup', 'Héron', 'Bison',
                 'Puma'])[(n / 10) % 10 + 1] || ' ' || n as pseudo
from generate_series(1, 300) n;

insert into auth.users (
  instance_id, id, email, aud, role, email_confirmed_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  raw_app_meta_data, raw_user_meta_data
)
select '00000000-0000-0000-0000-000000000000'::uuid, id, 'hist-' || lpad(n::text, 3, '0') || '@example.test',
       'authenticated', 'authenticated', now(), now(), now(), '', '', '', '',
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb
from hist_players
on conflict (id) do nothing;

-- About 70 % of the players have a club; the clubs are uneven, so several pass any minimum.
insert into profiles (id, pseudo, bib_number, bib_color, age_confirmed_at, club_id, created_at)
select id, pseudo, (n * 37) % 1000, (array['blue', 'red', 'gold', 'green', 'white', 'night'])[n % 6 + 1],
       now(), case when n % 10 < 7 then pg_temp.hist_id('9d00', (n * n) % 12 + 1) end,
       pg_temp.hist_start((select min(s) from hist_seasons)) + (n % 60)
from hist_players
on conflict (id) do nothing;

-- ---------- Leagues ----------
-- League n: a window of `size` consecutive players (mod 300); its owner is the first of them.
-- 1..28 grow from 3 to 50 players, 29 has 80, 30 is public with 200. Closed on N-1: 6 leagues.
create temp table hist_leagues on commit drop as
select n, pg_temp.hist_id('9e00', n) as id,
       'Ligue historique ' || n as name,
       case when n <= 28 then 3 + ((n - 1) * 47) / 27 when n = 29 then 80 else 200 end as size,
       case when (n * 37) % 300 = 0 then 300 else 300 - (n * 37) % 300 end as owner,
       (n % 4 = 0 or n >= 29) as is_public,
       n in (5, 10, 15, 20, 25, 27) as closing
from generate_series(1, 30) n;

create temp table hist_new_leagues on commit drop as
with ins as (
  insert into leagues (id, name, owner_id, is_public, created_at)
  select l.id, l.name, p.id, l.is_public,
         pg_temp.hist_start((select min(s) from hist_seasons)) + 1
  from hist_leagues l join hist_players p on p.n = l.owner
  on conflict (id) do nothing
  returning id
)
select id from ins;

create temp table hist_members on commit drop as
select l.id as league_id, l.n as league, p.id as user_id, p.n as player, l.owner = p.n as is_owner
from hist_leagues l
join hist_players p on (p.n + l.n * 37) % 300 < l.size
where l.id in (select id from leagues where closed_at is null);

insert into league_members (league_id, user_id, role, joined_at)
select league_id, user_id, case when is_owner then 'owner'::league_role else 'member'::league_role end,
       pg_temp.hist_start((select min(s) from hist_seasons)) + 2
from hist_members
on conflict do nothing;

-- The competitions each league counts: about two thirds of the eight.
insert into league_competitions (league_id, competition_id)
select l.id, c.id
from hist_leagues l
join hist_competitions k on (l.n + k.k + k.s) % 3 <> 0
join competitions c on c.slug = k.slug
where l.id in (select id from leagues where closed_at is null)
on conflict do nothing;

-- ---------- Predictions (new events only) ----------
-- About 60 % of the players play each competition; the podium is a mix of the four strongest
-- athletes of the start list, as in demo.sql.
with patterns (i, p) as (
  select row_number() over () - 1, p from unnest(array[
    'abc', 'bac', 'acb', 'bca', 'cab', 'cba', 'abd', 'bad', 'adb', 'bda', 'dab', 'dba',
    'acd', 'cad', 'adc', 'cda', 'dac', 'dca', 'bcd', 'cbd', 'bdc', 'cdb', 'dbc', 'dcb']) as p
)
insert into predictions (user_id, event_id, p1, p2, p3)
select pl.id, e.id,
       s.s[ascii(substr(pt.p, 1, 1)) - 96], s.s[ascii(substr(pt.p, 2, 1)) - 96],
       s.s[ascii(substr(pt.p, 3, 1)) - 96]
from hist_new_events e
join hist_start_lists s on s.event_id = e.id
join hist_players pl on abs(hashtext(pl.n || '/' || e.s || '/' || e.k)) % 10 < 6
join patterns pt on pt.i = abs(hashtext(pl.n || '/' || e.id::text)) % 24
where not exists (select 1 from predictions x where x.user_id = pl.id and x.event_id = e.id);

insert into league_predictions (league_id, user_id, event_id)
select lm.league_id, p.user_id, p.event_id
from predictions p
join hist_new_events e on e.id = p.event_id
join league_members lm on lm.user_id = p.user_id
join league_competitions lc on lc.league_id = lm.league_id and lc.competition_id = p.competition_id
join leagues l on l.id = lm.league_id and l.closed_at is null
where p.user_id::text like '00000000-0000-4000-9c00-%'
on conflict do nothing;

-- ---------- Dates of the new events ----------
update events ev
set starts_at = t.at, lock_at = t.at - interval '5 minutes'
from hist_event_times t
where ev.id = t.id;

-- ---------- Results ----------
-- The arrival shuffles the start list a little; the marks are all slower than any record of the
-- invented athletes, so no personal or season best is written.
insert into results (event_id, athlete_id, rank, mark)
select p.event_id, p.athlete_id, p.place, pg_temp.hist_mark(p.base + p.step * (p.place + 6), p.step)
from (
  select n.id as event_id, a.id as athlete_id, a.base, a.step,
         row_number() over (partition by n.id
                            order by a.r + (abs(hashtext(n.id::text)) + a.r * a.r) % 3, a.r) as place
  from hist_new_events n
  join hist_start_lists l on l.event_id = n.id
  join hist_athletes a on a.disc = l.disc
) p
where not exists (select 1 from results r where r.event_id = p.event_id);

insert into event_performances (event_id, athlete_id, status, place, mark)
select r.event_id, r.athlete_id, 'ok', r.rank, r.mark
from results r join hist_new_events e on e.id = r.event_id
on conflict do nothing;

-- ---------- Points ----------
-- The rows above are not in the planner's statistics yet. When autoanalyze last saw these tables
-- empty, it expects one row and reads every prediction again for each one: 100 s instead of 3.
analyze predictions, results, hist_new_events, hist_players;

-- Same rules and same query as « Points of the demo players » in demo.sql (scoring_rules of the
-- database, as src/domain/scoring.ts): exact place, on the podium at another place, perfect
-- podium, flair; no league joker nor FrenchTrack podium here. Keep both in step.
create temp table hist_scores on commit drop as
with rules as (
  select max(value) filter (where key = 'exact_slot') as exact_slot,
         max(value) filter (where key = 'wrong_place') as wrong_place,
         max(value) filter (where key = 'perfect_podium') as perfect_podium,
         max(value) filter (where key = 'flair_bonus') as flair_bonus,
         max(value) filter (where key = 'flair_threshold') as flair_threshold,
         max(value) filter (where key = 'flair_min_players') as flair_min_players,
         max(value) filter (where key = 'joker_double') as joker_double,
         max(value) filter (where key = 'joker_all_or_nothing') as joker_all_or_nothing
  from scoring_rules
),
podium as (
  select r.event_id,
         max(r.athlete_id::text) filter (where r.rank = 1)::uuid as r1,
         max(r.athlete_id::text) filter (where r.rank = 2)::uuid as r2,
         max(r.athlete_id::text) filter (where r.rank = 3)::uuid as r3
  from results r join hist_new_events e on e.id = r.event_id
  group by r.event_id
),
field as (
  select pr.event_id, count(*) as players, count(*) filter (where pr.p1 = po.r1) as winner_picks
  from predictions pr join podium po using (event_id)
  group by pr.event_id
),
slots as (
  select pr.user_id, pr.event_id, pr.competition_id, f.players, f.winner_picks,
         pr.p1 = po.r1 as e1, pr.p2 = po.r2 as e2, pr.p3 = po.r3 as e3,
         coalesce(pr.p1 in (po.r2, po.r3), false) as o1,
         coalesce(pr.p2 in (po.r1, po.r3), false) as o2,
         coalesce(pr.p3 in (po.r1, po.r2), false) as o3
  from predictions pr
  join podium po using (event_id)
  join field f using (event_id)
  where pr.user_id in (select id from hist_players)
),
counted as (
  select s.*, (s.e1::int + s.e2::int + s.e3::int) = 3 as perfect,
         s.e1 and s.players >= ru.flair_min_players
           and s.winner_picks::numeric / s.players < ru.flair_threshold as flair,
         (s.e1::int + s.e2::int + s.e3::int) * ru.exact_slot
           + (s.o1::int + s.o2::int + s.o3::int) * ru.wrong_place as base_points,
         (s.e1::int + s.e2::int + s.e3::int + s.o1::int + s.o2::int + s.o3::int) * ru.exact_slot
           as net_points
  from slots s, rules ru
),
totals as (
  select c.*,
         (c.base_points + case when c.perfect then ru.perfect_podium else 0 end
                        + case when c.flair then ru.flair_bonus else 0 end)::int as points,
         (c.net_points + case when c.perfect then ru.perfect_podium else 0 end
                       + case when c.flair then ru.flair_bonus else 0 end)::int as net
  from counted c, rules ru
)
select c.user_id, c.event_id, c.competition_id, c.points,
       jsonb_build_object('jokers', jsonb_build_object(
         'double', round(c.points * ru.joker_double)::int,
         'all_or_nothing', case when c.perfect then round(c.points * ru.joker_all_or_nothing)::int else 0 end,
         'safety_net', c.net, 'spy', c.points, 'outsider', c.points),
       'reasons',
         (case when c.e1 then '[{"kind":"exact","slot":1}]' when c.o1 then '[{"kind":"on_podium","slot":1}]' else '[]' end)::jsonb
      || (case when c.e2 then '[{"kind":"exact","slot":2}]' when c.o2 then '[{"kind":"on_podium","slot":2}]' else '[]' end)::jsonb
      || (case when c.e3 then '[{"kind":"exact","slot":3}]' when c.o3 then '[{"kind":"on_podium","slot":3}]' else '[]' end)::jsonb
      || (case when c.perfect then '[{"kind":"perfect_podium"}]' else '[]' end)::jsonb
      || (case when c.flair then '[{"kind":"flair"}]' else '[]' end)::jsonb) as detail
from totals c, rules ru;

insert into score_events (user_id, event_id, competition_id, source, points, reason, detail)
select user_id, event_id, competition_id, 'prediction', points, 'prediction', detail
from hist_scores s
where not exists (select 1 from score_events x
                  where x.user_id = s.user_id and x.event_id = s.event_id and x.source = 'prediction');

update predictions pr
set points_awarded = s.points
from hist_scores s
where pr.user_id = s.user_id and pr.event_id = s.event_id;

-- ---------- Closed leagues ----------
-- Closed on N-1, as close_league does: the rankings of their seasons frozen, then read only.
-- Only leagues created by this load; a league closed by an earlier load is not touched.
select private.freeze_league_season(l.id, h.s)
from hist_leagues l
join hist_new_leagues n on n.id = l.id
cross join hist_seasons h
where l.closing;

update leagues
set closed_at = least(now(), pg_temp.hist_start((select max(s) from hist_seasons) + 1) + 10)
where id in (select l.id from hist_leagues l join hist_new_leagues n on n.id = l.id where l.closing);

commit;
