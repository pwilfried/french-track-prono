-- pgTAP: three families, field events together (#2099). Two leagues played at the same time, one
-- place per family and a bench of two: « Trois » with three families (sprint, distance, field),
-- « Quatre » with four (jumps and throws apart). Player 1 is in both, with the same athletes:
--   a1 F 100 m   a2 M 800 m   a3 F long jump   a4 M shot put   a5 M triple jump   a6 M discus
-- all entered in c1 (open). The admin sets the general rules only with the second factor, and a
-- lineup that cannot be played is refused even by a direct call. Rolled back at the end.
begin;
select plan(27);

insert into auth.users (id, email) values
  ('3fa00000-0000-0000-0000-000000000001', 'three-one@example.test'),
  ('3fa00000-0000-0000-0000-000000000002', 'three-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('3fa00000-0000-0000-0000-000000000001', 'Trois Une', now()),
  ('3fa00000-0000-0000-0000-000000000002', 'Trois Admin', now());
update profiles set is_admin = true where id = '3fa00000-0000-0000-0000-000000000002';

create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('3fa00000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid
$$;
create function pg_temp.competition() returns uuid language sql immutable as $$
  select '3fa00000-0000-0000-0000-0000000000c1'::uuid
$$;
create function pg_temp.league(p_families int) returns uuid language sql immutable as $$
  select ('3fa00000-0000-0000-0000-0000000000f' || p_families)::uuid
$$;
grant execute on function pg_temp.athlete(int), pg_temp.competition(), pg_temp.league(int)
  to authenticated;

-- The defaults of 22 Dec. 2026.
select is((select rules -> 'lineup' from manager_rules),
          '{"max": 6, "perFamily": 2, "bench": 4, "families": 3}'::jsonb,
          'the general rules hold three families of two places and four substitutes');
select is((select array_agg(q ->> 'family' order by n) from manager_rules,
            jsonb_array_elements(rules -> 'quotas') with ordinality q(q, n)),
          array['sprint', 'distance', 'field'], 'one quota per family, field events together');
select is((select (rules ->> 'budget')::int || '/' || (rules ->> 'minTeamSize')
           from manager_rules), '500/16', 'a budget of 500 for 16 athletes at least');

-- Nobody but the database runs the new helpers.
select ok(not has_function_privilege('authenticated',
            'private.manager_family(text, uuid)', 'execute')
          and not has_function_privilege('anon', 'private.manager_family(text, uuid)', 'execute'),
          'a player cannot run the family of a league');
select ok(not has_function_privilege('authenticated',
            'private.manager_league_families(uuid)', 'execute')
          and not has_function_privilege('authenticated',
            'private.manager_athlete_family(uuid, uuid)', 'execute')
          and not has_function_privilege('authenticated',
            'private.manager_playable_lineup(jsonb)', 'execute')
          and not has_function_privilege('authenticated',
            'private.manager_in_family(text, text)', 'execute'),
          'nor the other helpers of the families');

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'three-' || n, 'Three Athlete ' || n, 'FRA', sex
from (values (1, 'F'), (2, 'M'), (3, 'F'), (4, 'M'), (5, 'M'), (6, 'M')) as t(n, sex);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), discipline, true
from (values (1, '100 m'), (2, '800 m'), (3, 'Saut en longueur'), (4, 'Lancer du poids'),
             (5, 'Triple saut'), (6, 'Lancer du disque')) as t(n, discipline);
insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.competition(), 'three-c1', 'Three Meeting', current_date + 3, current_date + 3);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.competition(), 'three-e' || k, discipline, gender, now() + interval '2 days',
       now() + interval '2 days'
from (values (1, '100 m', 'F'), (2, '800 m', 'M'), (3, 'Saut en longueur', 'F'),
             (4, 'Lancer du poids', 'M'), (5, 'Triple saut', 'M'),
             (6, 'Lancer du disque', 'M')) as t(k, discipline, gender);
insert into entries (event_id, athlete_id)
select e.id, pg_temp.athlete(k) from events e, generate_series(1, 6) k
where e.slug = 'three-e' || k;

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             mercato_closed_at)
select pg_temp.league(f), 'Familles ' || f, '3fa00000-0000-0000-0000-000000000001',
       jsonb_build_object('budget', 100, 'minTeamSize', 6, 'quotas', q,
                          'lineup', jsonb_build_object('max', f, 'perFamily', 1, 'bench', 2,
                                                       'families', f)),
       array[pg_temp.competition()], now() - interval '3 days', now() - interval '1 day'
from (values
  (3, '[{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 3},
        {"family": "distance", "min": 1, "minPerSex": 0, "maxPerSex": 3},
        {"family": "field", "min": 4, "minPerSex": 1, "maxPerSex": 4}]'::jsonb),
  (4, '[{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 3},
        {"family": "distance", "min": 1, "minPerSex": 0, "maxPerSex": 3},
        {"family": "jumps", "min": 2, "minPerSex": 1, "maxPerSex": 3},
        {"family": "throws", "min": 2, "minPerSex": 0, "maxPerSex": 3}]'::jsonb)) as t(f, q);
insert into manager_members (league_id, user_id)
select pg_temp.league(f), '3fa00000-0000-0000-0000-000000000001' from (values (3), (4)) t(f);
insert into manager_rounds (league_id, round, ends_at)
select pg_temp.league(f), 1, now() from (values (3), (4)) t(f);
insert into manager_awards (league_id, athlete_id, user_id, amount, round)
select pg_temp.league(f), pg_temp.athlete(a), '3fa00000-0000-0000-0000-000000000001', 5, 1
from (values (3), (4)) t(f), generate_series(1, 6) a;

-- The families of each league, side by side.
select is(private.manager_league_families(pg_temp.league(3)),
          array['sprint', 'distance', 'field'], 'the league of three plays sprint, distance, field');
select is(private.manager_league_families(pg_temp.league(4)),
          array['sprint', 'distance', 'jumps', 'throws'], 'the league of four keeps jumps and throws');
select is(private.manager_family('throws', pg_temp.league(3)) || '/'
          || private.manager_family('horizontal_jumps', pg_temp.league(3)) || '/'
          || private.manager_family('throws', pg_temp.league(4)),
          'field/field/throws', 'a thrower is in the field events only where they are together');
select is(private.manager_athlete_family(pg_temp.athlete(5), pg_temp.league(3)), 'field',
          'a triple jumper of the league of three is in the field events');

-- Quotas: jumpers and throwers count in `field`.
select private.check_manager_teams(pg_temp.league(3));
select private.check_manager_teams(pg_temp.league(4));
select ok((select bool_and(team_compliant) from manager_members
           where league_id in (pg_temp.league(3), pg_temp.league(4))),
          'the same team is compliant in both leagues: four field athletes, two jumpers, two throwers');
select ok(private.manager_team_compliant(pg_temp.league(3), '3fa00000-0000-0000-0000-000000000001'),
          'the complement sees the team of three as compliant');

create function pg_temp.save(p_families int, p_starters int[], p_bench int[],
                             p_substitute_for int default null, p_substitute int default null)
returns text language sql as $$
  select format('select save_manager_lineup(%L, %L, %L)', pg_temp.league(p_families),
    pg_temp.competition(),
    jsonb_build_object(
      'starters', (select jsonb_agg(jsonb_build_object('athlete', pg_temp.athlete(s))
                                    || case when s = p_substitute_for
                                            then jsonb_build_object('substitute',
                                                   pg_temp.athlete(p_substitute))
                                            else '{}'::jsonb end order by o)
                   from unnest(p_starters) with ordinality u(s, o)),
      'bench', coalesce((select jsonb_agg(jsonb_build_object('athlete', pg_temp.athlete(b))
                                          order by o)
                         from unnest(p_bench) with ordinality u(b, o)), '[]')))
$$;
grant execute on function pg_temp.save(int, int[], int[], int, int) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"3fa00000-0000-0000-0000-000000000001",
  "role":"authenticated","aal":"aal2"}', true);

-- Three families: three places, one for the field events.
select lives_ok(pg_temp.save(3, array[1, 2, 4], array[3], 4, 3),
  'with field events together, a jumper on the bench replaces a thrower');
select is((select cardinality(athlete_ids) from manager_lineups
           where league_id = pg_temp.league(3)), 3, 'the league of three has three starters');
select throws_ok(pg_temp.save(3, array[1, 2, 3, 4], '{}'), 'FT024', null,
  'a jumper and a thrower cannot both hold the one field place');
select throws_ok(pg_temp.save(3, array[1, 2], '{}'), 'FT024', null,
  'the field place cannot stay empty when the team can fill it');

-- Four families, the same team, at the same time.
select throws_ok(pg_temp.save(4, array[1, 2, 3, 4], array[5], 4, 5), 'FT037', null,
  'with jumps and throws apart, a jumper cannot replace a thrower');
select lives_ok(pg_temp.save(4, array[1, 2, 3, 4], array[6], 4, 6),
  'a thrower replaces a thrower');
select is((select cardinality(athlete_ids) from manager_lineups
           where league_id = pg_temp.league(4)), 4, 'the league of four has four starters');
select is((select cardinality(athlete_ids) from manager_lineups
           where league_id = pg_temp.league(3)), 3, '…and the league of three keeps its three');

-- The general rules: an admin with the second factor, and a lineup that can be played.
select throws_ok($$select admin_set_manager_rules(
    (select rules from manager_rules) || '{"budget": 600}', '{}')$$, '42501', null,
  'a player cannot set the rules');
select set_config('request.jwt.claims', '{"sub":"3fa00000-0000-0000-0000-000000000002",
  "role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_set_manager_rules(
    (select rules from manager_rules) || '{"budget": 600}', '{}')$$, '42501', null,
  'an admin without the second factor cannot set the rules');
select set_config('request.jwt.claims', '{"sub":"3fa00000-0000-0000-0000-000000000002",
  "role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || '{"lineup": {"max": 8, "perFamily": 2, "bench": 4, "families": 3}}', '{}')$$,
  '22023', null, 'starters other than families × places are refused');
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || '{"lineup": {"max": 12, "perFamily": 4, "bench": 0, "families": 3}}', '{}')$$,
  '22023', null, 'four places per family are refused');
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || '{"minTeamSize": 9}', '{}')$$,
  '22023', null, 'starters and bench above the minimum team are refused');
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || '{"lineup": {"max": 9, "perFamily": 3, "bench": 4, "families": 3},
         "quotas": [{"family": "sprint", "min": 2, "minPerSex": 1, "maxPerSex": 5},
                    {"family": "distance", "min": 4, "minPerSex": 1, "maxPerSex": 5},
                    {"family": "field", "min": 4, "minPerSex": 1, "maxPerSex": 5}]}', '{}')$$,
  '22023', null, 'a quota below the places of its family is refused');
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || '{"lineup": {"max": 8, "perFamily": 2, "bench": 4, "families": 4}}', '{}')$$,
  '22023', null, 'four families with the quotas of three are refused');
select lives_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || '{"lineup": {"max": 9, "perFamily": 3, "bench": 4, "families": 3}}', '{}')$$,
  'an admin with the second factor sets three places per family');
reset role;

select * from finish();
rollback;
