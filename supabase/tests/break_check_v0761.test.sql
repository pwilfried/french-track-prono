-- pgTAP: the attacks of the v0.76.1 break check that the database pushes back (#2906), on the fixes
-- of v0.76.1: « autre athlète » in the figures of an evening (#2896), the recap (#2904), drafts
-- (#2901), the evening of a late final (#2917) and the relay teams of a country (#2919).
-- Rolled back at the end.
begin;
select plan(30);

create function pg_temp.player(n int) returns uuid language sql immutable as
$$ select ('29060000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.athlete(n int) returns uuid language sql immutable as
$$ select ('29060000-aaaa-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.event(n int) returns uuid language sql immutable as
$$ select ('29060000-eeee-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.sign_in(n int, aal text default 'aal2') returns void language sql as
$$ select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.player(n),
     'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.counts(n int) returns jsonb language sql as $$
  select f -> 'counts' from jsonb_array_elements(admin_evening_story('v0761-attack', '2031-02-05') -> 'finals') f
  where f ->> 'event_id' = pg_temp.event(n)::text
$$;
create function pg_temp.of(n int, p_athlete int) returns jsonb language sql as $$
  select a from jsonb_array_elements(pg_temp.counts(n) -> 'athletes') a
  where a ->> 'athlete_id' = pg_temp.athlete(p_athlete)::text
$$;
create function pg_temp.team(p_name text, p_country text, p_gender text) returns jsonb
language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('index', 0, 'name', p_name, 'country', p_country,
    'slug', 'v0761-equipe', 'gender', p_gender, 'team', true))
$$;
grant execute on function pg_temp.player(int), pg_temp.sign_in(int, text),
  pg_temp.team(text, text, text) to authenticated, anon;

-- 1 is the admin, 2 to 5 count, 6 is an invented account and 7 is blocked.
insert into auth.users (id, email)
select pg_temp.player(n), case when n = 6 then 'v0761-6@example.test'
                               else 'v0761-' || n || '@players.example' end
from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, blocked_at)
select pg_temp.player(n), 'Attaque Bilan ' || n, now(), n = 1, case when n = 7 then now() end
from generate_series(1, 7) n;
insert into competitions (id, slug, name, starts_on, ends_on)
values ('29060000-cccc-0000-0000-000000000001', 'v0761-attack', 'Attaque Bilan', '2031-02-05', '2031-02-06');
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'v0761-attack-' || n, 'Attaquée Bilan ' || n, 'FRA', 'F'
from generate_series(1, 5) n;
-- 1 has odds for the athletes 1 and 2 only, 2 has none, 3 stays open. 4 starts at 5:59 am the next
-- morning, still this evening; 5 at 6 am, the next day.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.event(v.n), '29060000-cccc-0000-0000-000000000001', 'v0761-attack-' || v.n,
       v.discipline, 'F', 'final', v.starts_at::timestamptz, now() + interval '1 hour'
from (values (1, '100 m', '2031-02-05 19:00+01'), (2, '200 m', '2031-02-05 20:00+01'),
             (3, '400 m', '2031-02-05 21:00+01'), (4, '800 m', '2031-02-06 05:59+01'),
             (5, '1500 m', '2031-02-06 06:00+01')) as v(n, discipline, starts_at);
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 5) e, generate_series(1, 5) a;
insert into event_odds (event_id, athlete_id, odds)
select pg_temp.event(e), a.id, 3
from (values (1), (3)) as o(e), (values (pg_temp.athlete(1)), (pg_temp.athlete(2)), (null)) as a(id);

alter table predictions disable trigger trg_prediction_lock;
-- Everyone, the invented and the blocked accounts too, has « autre athlète » first on 1 and 3.
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.player(p), pg_temp.event(e), '29060000-cccc-0000-0000-000000000001', null,
       pg_temp.athlete(1), pg_temp.athlete(2)
from generate_series(2, 7) p, (values (1), (3)) as v(e);
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.player(p), pg_temp.event(2), '29060000-cccc-0000-0000-000000000001',
       pg_temp.athlete(1), pg_temp.athlete(2), pg_temp.athlete(3)
from generate_series(6, 7) p;
update events set lock_at = now() - interval '1 minute' where id in (pg_temp.event(1), pg_temp.event(2));

-- 1. « Autre athlète » and the accounts that do not count ------------------------------------------
select pg_temp.sign_in(1);
select is(pg_temp.counts(1) -> 'others', '{"first": 4, "second": 0, "third": 0}'::jsonb,
  'the « autre athlète » of an invented and of a blocked account does not count');
select is(pg_temp.counts(1) -> 'predictions', '4'::jsonb, 'nor does their prediction');
select is(pg_temp.counts(2) -> 'predictions', '0'::jsonb,
  'a final predicted by those accounts only has no prediction');
select is(pg_temp.counts(2) -> 'others', '{"first": 0, "second": 0, "third": 0}'::jsonb,
  'and says so without an empty figure');
select is(pg_temp.counts(3), 'null'::jsonb,
  'an open final does not give how many have « autre athlète » either');
select is(admin_evening_story('v0761-attack', '2031-02-05') -> 'players', '4'::jsonb,
  'the players of the evening leave those accounts out');

-- 2. The podium of athletes without odds, tied -----------------------------------------------------
insert into results (event_id, athlete_id, rank) values
  (pg_temp.event(1), pg_temp.athlete(3), 1), (pg_temp.event(1), pg_temp.athlete(4), 1),
  (pg_temp.event(1), pg_temp.athlete(1), 3);
select is((pg_temp.of(1, 3) -> 'without_odds')::text || (pg_temp.of(1, 4) -> 'without_odds')::text,
  'truetrue', 'two tied winners without odds both say so');
select is(pg_temp.counts(1) -> 'exact_places', '4'::jsonb,
  '« autre athlète » finds the tied win once, not twice');
update results set athlete_id = pg_temp.athlete(1), rank = 1
where event_id = pg_temp.event(1) and athlete_id = pg_temp.athlete(1);
update results set rank = 3
where event_id = pg_temp.event(1) and athlete_id = pg_temp.athlete(4);
select is(pg_temp.counts(1) -> 'exact_places', '4'::jsonb,
  'it still finds the win shared by an athlete with odds and one without');
delete from results where event_id = pg_temp.event(1) and athlete_id = pg_temp.athlete(3);
select is(pg_temp.counts(1) -> 'exact_places', '0'::jsonb,
  'and finds nothing when the only winner has odds');
select is(pg_temp.of(1, 1) -> 'first', '0'::jsonb,
  'those picks are never given to the winner who has odds');

-- 3. The evening of a late final, and a competition put back to draft ------------------------------
select isnt(pg_temp.counts(4), null, 'a final at 5:59 am belongs to the evening before');
select is(pg_temp.counts(5), null, 'a final at 6 am does not');
select is(jsonb_array_length(admin_evening_story('v0761-attack', '2031-02-06') -> 'finals'), 1,
  'and is alone in its own day');
update competitions set is_draft = true where slug = 'v0761-attack';
select is(admin_evening_story('v0761-attack', '2031-02-05'), null,
  'put back to draft, the evening says nothing, « autre athlète » included');
select is(admin_evening_story('v0761-attack', '2031-02-06'), null, 'nor does its next day');
update competitions set is_draft = false where slug = 'v0761-attack';

-- 4. The relay teams of a country ------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', 'M'))$$,
  '42501', null, 'a visitor cannot create a team');
select throws_ok($$select admin_import_program('v0761-attack', '[]', '[]')$$, '42501', null,
  'nor import a program');
set local role authenticated;
select pg_temp.sign_in(2);
select throws_ok($$select admin_import_program('v0761-attack', '[]',
    pg_temp.team('Pays Attaqué', 'QZA', 'M'))$$, '42501', null, 'a player cannot either');
select pg_temp.sign_in(1, 'aal1');
select throws_ok($$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', 'M'))$$,
  '42501', null, 'nor an admin without their second factor');

select pg_temp.sign_in(1);
select lives_ok($$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', 'X'))$$,
  'the mixed team of a country is created');
select lives_ok($$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', 'M'))$$,
  'then its men''s team');
select lives_ok($$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', 'F'))$$,
  'and its women''s team');
select is((select count(distinct slug)::int from athletes where country_code = 'QZA'), 3,
  'each has its own address');
select throws_ok($$select admin_create_athletes(pg_temp.team('PAYS  attaque', 'qza', 'X'))$$,
  '23505', null, 'the mixed team cannot be created again in other letters');
select throws_ok($$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', 'Z'))$$,
  '22023', null, 'a made-up sex does not get round the check');
select throws_ok($$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', null))$$,
  '22023', null, 'nor does no sex');
select throws_ok(
  $$select admin_create_athletes(pg_temp.team('Pays Attaqué', 'QZA', 'F') #- '{0,team}')$$,
  '23505', null, 'nor a team that does not say it is one');
select throws_ok(
  $$select admin_create_athletes(pg_temp.team('Attaquée Bilan un', 'QZB', 'F')
      || pg_temp.team('Attaquée Bilan un', 'QZC', 'F'))$$,
  '23505', null, 'nor the same team twice in one call, under two countries');
reset role;
select is((select count(*)::int from private.athlete_duplicate_pairs() p
           join athletes a on a.id = p.a where a.country_code = 'QZA'), 0,
  'the three teams of a country are never offered as duplicates to merge');

select * from finish();
rollback;
