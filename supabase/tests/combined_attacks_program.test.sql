-- pgTAP: issue #2372 (final check of v0.77 and v0.78): the program of a whole championship, taken back
-- with « Tout annuler ». 36 finals of 24 athletes, 96 of them created by the import (a program with
-- more than 100 new athletes has its own issue, #3081). Nothing goes once one player has predicted
-- one of them; otherwise everything the import created goes, and only that.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(13);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('c2372300-0000-0000-0000-00000000000' || n)::uuid
$$;
-- The error code of a call sent by player n, « ok » without one.
create function pg_temp.sent(n int, p_call text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'select ' || p_call;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
insert into auth.users (id, email)
select pg_temp.u(n), 'championnat-' || n || '@example.test' from generate_series(1, 2) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), 'Championnat ' || n, now(), n = 2 from generate_series(1, 2) n;
insert into competitions (id, slug, name, starts_on, ends_on)
select 'c2372300-0000-0000-0001-000000000001', 'championnat-2372', 'Championnat 2372', d + 5, d + 9
from (select (now() at time zone 'Europe/Paris')::date as d) today;
-- A final typed by hand before the PDF.
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
values ('c2372300-0000-0000-0001-000000000001', 'championnat-2372-main', 'Mile', 'F',
        now() + interval '5 days', now() + interval '5 days');

-- 18 individual events for women and for men; the 48 athletes of a sex share its start lists.
create function pg_temp.program() returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('slug', '',
           'new_slug', 'championnat-2372-' || (d.n - 1) * 2 + g.k,
           'discipline', d.name, 'gender', g.gender,
           'starts_at', now() + interval '6 days' + d.n * interval '30 minutes',
           'lock_at', now() + interval '6 days' + d.n * interval '30 minutes',
           'entries', (select jsonb_agg(jsonb_build_object(
                                'new', (g.k * 48 + ((d.n - 1) * 12 + a) % 48)::text))
                       from generate_series(0, 23) a)))
  from (select name, row_number() over (order by name)::int as n from disciplines
        where name <> 'Mile' and name not like 'Relais%' order by name limit 18) d,
       (values (0, 'F'), (1, 'M')) g(k, gender)
$$;
create function pg_temp.athletes() returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object('index', n::text, 'slug', 'championnat-2372-' || n,
           'name', 'Inventée Z' || chr(65 + n / 26) || chr(97 + n % 26), 'country', 'FRA',
           'gender', case when n < 48 then 'F' else 'M' end))
  from generate_series(0, 95) n
$$;
-- « finals, start list lines, athletes created ».
create function pg_temp.size() returns text language sql stable security definer as $$
  select (select count(*) from public.events
          where competition_id = 'c2372300-0000-0000-0001-000000000001')
    || ', ' || (select count(*) from public.entries en join public.events e on e.id = en.event_id
                where e.competition_id = 'c2372300-0000-0000-0001-000000000001')
    || ', ' || (select count(*) from public.athletes where name like 'Inventée Z__')
$$;
grant execute on function pg_temp.u(int), pg_temp.sent(int, text), pg_temp.program(),
  pg_temp.athletes(), pg_temp.size() to authenticated;
create temp table before_import as select count(*) as athletes from athletes;

set local role authenticated;
select is(pg_temp.size(), '1, 0, 0', 'before: the final typed by hand');
select is(pg_temp.sent(1,
    'admin_import_program(''championnat-2372'', pg_temp.program(), pg_temp.athletes())'),
  '42501', 'a player imports nothing');
select is(pg_temp.sent(2,
    'admin_import_program(''championnat-2372'', pg_temp.program(), pg_temp.athletes())'),
  'ok', 'the admin imports the whole championship');
select is(pg_temp.size(), '37, 864, 96', '36 finals of 24 athletes, 96 of them new');
select is(pg_temp.sent(2,
    'admin_import_program(''championnat-2372'', pg_temp.program(), pg_temp.athletes())'),
  '23505', 'the same program sent again is refused');
select is(pg_temp.size(), '37, 864, 96', 'no final and no athlete twice');

-- One player predicts one final out of 36.
select is(pg_temp.sent(1, 'create_league(''Ligue Championnat'', array[''championnat-2372''])'), 'ok',
  'a player opens a league on the championship');
insert into predictions (user_id, event_id, p1, p2, p3)
select pg_temp.u(1), e.id, x.a[1], x.a[2], x.a[3]
from events e, lateral (select array_agg(athlete_id order by athlete_id) as a from entries
                        where event_id = e.id) x
where e.slug = 'championnat-2372-7';
select is(pg_temp.sent(2, 'admin_undo_program_import(''championnat-2372'')'), 'FT070',
  'the import is not taken back any more');
select is(pg_temp.size(), '37, 864, 96', 'not a single final is gone');

-- The player takes the podium back: the whole program goes.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(1),
  'role', 'authenticated', 'aal', 'aal2')::text, true);
delete from predictions where user_id = pg_temp.u(1);
select is(pg_temp.sent(2, 'admin_undo_program_import(''championnat-2372'')'), 'ok',
  'with no podium left, the import is taken back');
select is(pg_temp.size(), '1, 0, 0', 'the final typed by hand stays, alone');
select is(pg_temp.sent(2, 'admin_undo_program_import(''championnat-2372'')'), 'P0002',
  'and there is nothing left to take back');
reset role;
select is((select count(*) from athletes), (select athletes from before_import),
  'the catalogue of athletes is the one of before');

select * from finish();
rollback;
