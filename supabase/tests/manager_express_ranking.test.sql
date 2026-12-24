-- pgTAP: the points and the ranking of a Manager express evening (#2041). 10, 7, 5, 3, 2 and 1 by
-- place; at equal points, fewer credits spent go ahead, same credits are ex aequo (the order is
-- the client's: here, the points and the credits returned). A result corrected changes the points
-- at once; an event called off counts for nobody, the credits spent stay those of the whole team.
-- Signed-in players only, and only after the lock; « Mes ligues »: the players who share a
-- predictions league with the caller. A blocked player stays out of the others' ranking.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('e2041000-0000-0000-0000-000000000001', 'joueuse@example.test'),
  ('e2041000-0000-0000-0000-000000000002', 'amie@example.test'),
  ('e2041000-0000-0000-0000-000000000003', 'seule@example.test'),
  ('e2041000-0000-0000-0000-000000000004', 'jumeau@example.test'),
  ('e2041000-0000-0000-0000-000000000005', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2041000-0000-0000-0000-000000000001', 'Joueuse Soir', now()),
  ('e2041000-0000-0000-0000-000000000002', 'Amie Soir', now()),
  ('e2041000-0000-0000-0000-000000000003', 'Seule Soir', now()),
  ('e2041000-0000-0000-0000-000000000004', 'Jumeau Soir', now()),
  ('e2041000-0000-0000-0000-000000000005', 'Admin Soir', now());
update profiles set is_admin = true where id = 'e2041000-0000-0000-0000-000000000005';
-- The player and her friend share a league; the two others share none with her.
insert into leagues (id, name, owner_id) values
  ('e2041000-0000-0000-0000-0000000000aa', 'Ligue Soir', 'e2041000-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id) values
  ('e2041000-0000-0000-0000-0000000000aa', 'e2041000-0000-0000-0000-000000000001'),
  ('e2041000-0000-0000-0000-0000000000aa', 'e2041000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into competitions (slug, name, starts_on, ends_on) values
  ('express-e2041', 'Meeting Soir', current_date + 10, current_date + 10);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, t.slug, t.discipline, t.gender, t.starts_at, t.starts_at - interval '5 minutes'
from (values
  ('z-100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('z-1500m', '1500 m', 'M', now() + interval '10 days 3 hours'),
  ('z-longueur', 'Saut en longueur', 'F', now() + interval '10 days 4 hours'))
  as t(slug, discipline, gender, starts_at)
cross join competitions c where c.slug = 'express-e2041';
-- Five entrants per event, priced 15, 12, 10, 7 and 4 credits.
insert into athletes (slug, name, country_code, gender)
select 'z-' || e.slug || '-' || n, 'Soir ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 5) n where e.slug like 'z-%';
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like 'z-' || e.slug || '-%'
where e.slug like 'z-%';

create function pg_temp.event_prices(p_slug text) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices',
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id,
                                         'price', (array[15, 12, 10, 7, 4])[a.n]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id
           where en.event_id = e.id) a))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text) to authenticated;
create function pg_temp.team(p_100 int, p_1500 int, p_longueur int) returns jsonb
language sql stable as $$
  select jsonb_agg(jsonb_build_object('event_id', e.id, 'athlete_id', a.id))
  from (values ('z-100m', p_100), ('z-1500m', p_1500), ('z-longueur', p_longueur)) t(slug, n)
  join events e on e.slug = t.slug
  join athletes a on a.slug = 'z-' || t.slug || '-' || t.n
$$;
grant execute on function pg_temp.team(int, int, int) to authenticated;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
-- The admin enters the places of an event ([athlete number, place or null for a DNS]).
create function pg_temp.places(p_slug text, p_lines int[][]) returns void language sql as $$
  delete from event_performances where event_id = (select id from events where slug = p_slug);
  insert into event_performances (event_id, athlete_id, status, place, mark)
  select e.id, a.id, case when l[2] is null then 'dns' else 'ok' end, l[2],
         case when l[2] is null then null else '10.00' end
  from events e,
       lateral (select array[p_lines[i][1], p_lines[i][2]] l
                from generate_subscripts(p_lines, 1) i) x
  join athletes a on true
  where e.slug = p_slug and a.slug = 'z-' || p_slug || '-' || x.l[1]
$$;
create temp table evening (id uuid, draft uuid);
grant select, insert on evening to authenticated;
grant select on evening to anon;
-- The ranking as the caller reads it: pseudo, points and credits, best first.
create function pg_temp.ranking(p_leagues boolean default false) returns text
language sql stable as $$
  select string_agg(r.pseudo || ' ' || r.points || ' ' || r.spent, ', '
                    order by r.points desc, r.spent, r.pseudo)
  from express_ranking((select id from evening), p_leagues) r
$$;
grant execute on function pg_temp.ranking(boolean) to authenticated;

set local role authenticated;
select pg_temp.as_user('e2041000-0000-0000-0000-000000000005');
insert into evening values (admin_create_express_evening('express-e2041'),
                            admin_create_express_evening('express-e2041'));
select admin_save_express_evening((select id from evening), 30, 3, jsonb_build_array(
  pg_temp.event_prices('z-100m'), pg_temp.event_prices('z-1500m'),
  pg_temp.event_prices('z-longueur')));
select admin_publish_express_evening((select id from evening));

-- Teams: 29, 23, 18 and 23 credits (the twin builds the friend's team).
select pg_temp.as_user('e2041000-0000-0000-0000-000000000001');
select save_express_team((select id from evening), pg_temp.team(1, 4, 4));
select pg_temp.as_user('e2041000-0000-0000-0000-000000000002');
select save_express_team((select id from evening), pg_temp.team(2, 4, 5));
select pg_temp.as_user('e2041000-0000-0000-0000-000000000003');
select save_express_team((select id from evening), pg_temp.team(3, 5, 5));
select pg_temp.as_user('e2041000-0000-0000-0000-000000000004');
select save_express_team((select id from evening), pg_temp.team(2, 4, 5));

select is(pg_temp.ranking(), null, 'before the lock, the ranking shows no line (no credits)');
select throws_ok($$select * from express_ranking((select draft from evening))$$, 'P0002', null,
  'an evening not published has no ranking');

-- The evening locks, the first results come in.
reset role;
alter table express_evenings disable trigger trg_freeze_published_evening;
update express_evenings set lock_at = now() - interval '1 minute'
where id = (select id from evening);
alter table express_evenings enable trigger trg_freeze_published_evening;

set local role anon;
select throws_ok($$select * from express_ranking((select id from evening))$$, '42501', null,
  'a visitor does not read the ranking');

reset role;
set local role authenticated;
select pg_temp.as_user('e2041000-0000-0000-0000-000000000001');
select is(pg_temp.ranking(),
  'Seule Soir 0 18, Amie Soir 0 23, Jumeau Soir 0 23, Joueuse Soir 0 29',
  'after the lock, every team is there with 0 points before any result');

reset role;
select pg_temp.places('z-100m', array[[1, 1], [2, 3], [3, 4], [4, 7], [5, null]]);
select pg_temp.places('z-1500m', array[[4, 2], [5, null]]);
select pg_temp.places('z-longueur', array[[5, 1], [4, 3]]);
set local role authenticated;
select pg_temp.as_user('e2041000-0000-0000-0000-000000000001');
-- Joueuse 10 + 7 + 5 = 22 for 29; Amie and Jumeau 5 + 7 + 10 = 22 for 23; Seule 3 + 0 + 10 = 13.
select is(pg_temp.ranking(),
  'Amie Soir 22 23, Jumeau Soir 22 23, Joueuse Soir 22 29, Seule Soir 13 18',
  '10, 7, 5, 3 by place, nothing for a DNS: at equal points the fewer credits go ahead');
select is((select count(distinct (points, spent))::int from express_ranking((select id from evening))
           where points = 22), 2,
  'same points and same credits: the two lines cannot be split (ex aequo)');
select is(pg_temp.ranking(true), 'Amie Soir 22 23, Joueuse Soir 22 29',
  '« Mes ligues »: the caller and the players of her leagues only');

select pg_temp.as_user('e2041000-0000-0000-0000-000000000003');
select is(pg_temp.ranking(true), 'Seule Soir 13 18',
  '« Mes ligues » without a league: the caller alone');
select is((select count(*)::int from express_ranking((select id from evening))), 4,
  'every participant is in the ranking of the evening');

-- The admin corrects the long jump: the 4th athlete wins, the 5th is third.
reset role;
select pg_temp.places('z-longueur', array[[4, 1], [5, 3]]);
set local role authenticated;
select pg_temp.as_user('e2041000-0000-0000-0000-000000000001');
select is(pg_temp.ranking(),
  'Joueuse Soir 27 29, Amie Soir 17 23, Jumeau Soir 17 23, Seule Soir 8 18',
  'a corrected result changes the points at once');

-- The long jump is called off: its picks go, the credits spent stay those of the whole team.
reset role;
delete from events where slug = 'z-longueur';
set local role authenticated;
select pg_temp.as_user('e2041000-0000-0000-0000-000000000001');
select is(pg_temp.ranking(),
  'Joueuse Soir 17 29, Amie Soir 12 23, Jumeau Soir 12 23, Seule Soir 3 18',
  'an event called off counts for nobody, and the credits stay those of the locked team');

-- A team written by hand (the credits are not the client's): nobody writes express_teams.
select throws_ok(
  $$update express_teams set spent = 0 where user_id = auth.uid()$$, '42501', null,
  'a player cannot lower the credits of their team');
select throws_ok(
  $$insert into event_performances (event_id, athlete_id, status, place, mark)
    select event_id, athlete_id, 'ok', 1, '9.00' from express_picks where user_id = auth.uid()
    limit 1$$, '42501', null,
  'a player cannot enter a result');

-- The moderation blocks the twin: out of the others' ranking, still in his own.
reset role;
update profiles set blocked_at = now() where id = 'e2041000-0000-0000-0000-000000000004';
set local role authenticated;
select pg_temp.as_user('e2041000-0000-0000-0000-000000000001');
select is(pg_temp.ranking(), 'Joueuse Soir 17 29, Amie Soir 12 23, Seule Soir 3 18',
  'a blocked player is out of the others'' ranking');
select pg_temp.as_user('e2041000-0000-0000-0000-000000000004');
select is((select count(*)::int from express_ranking((select id from evening))
           where pseudo = 'Jumeau Soir'), 1, 'a blocked player still sees his own line');

select has_function('express_ranking', array['uuid', 'boolean'], 'express_ranking exists');
select ok(not has_function_privilege('anon', 'express_ranking(uuid, boolean)', 'execute'),
  'anon cannot execute express_ranking');

select * from finish();
rollback;
