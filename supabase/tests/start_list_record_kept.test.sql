-- pgTAP (#3370): saving the records form without touching a mark of a start list PDF keeps its
-- source and its day. The form sends no date for such a mark: the day on file only says when the
-- PDF was read.
begin;
select plan(8);

insert into auth.users (id, email) values
  ('d3370000-0000-0000-0000-000000000001', 'admin3370@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3370000-0000-0000-0000-000000000001', 'Admin3370', now(), true);
insert into athletes (id, slug, name, country_code, gender) values
  ('a3370000-0000-0000-0000-000000000001', 'liste-3370', 'Liste Inventée', 'FRA', 'M');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, source)
values
  ('a3370000-0000-0000-0000-000000000001', '100 m', 'pr', '10.30', 10.30, null, 'start_list'),
  ('a3370000-0000-0000-0000-000000000001', '100 m', 'sb', '10.40', 10.40, (now() at time zone 'Europe/Paris')::date,
   'start_list');

create function pg_temp.record(p_kind text) returns text language sql stable as $$
  select mark || ' ' || source || ' ' || coalesce(record_date::text, '-')
  from athlete_records
  where athlete_id = 'a3370000-0000-0000-0000-000000000001' and kind = p_kind
$$;
grant execute on function pg_temp.record(text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d3370000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- What the form sends when the admin corrects the PB only.
select lives_ok($$select admin_set_athlete_record(
  'a3370000-0000-0000-0000-000000000001', '100 m', 'pr', '10.20', 10.20, null)$$,
  'an admin corrects the PB');
select lives_ok($$select admin_set_athlete_record(
  'a3370000-0000-0000-0000-000000000001', '100 m', 'sb', '10.40', 10.40, null)$$,
  'and sends the SB of the PDF as it was');
select is(pg_temp.record('pr'), '10.20 admin -', 'the PB is the one typed');
select is(pg_temp.record('sb'), '10.40 start_list ' || (now() at time zone 'Europe/Paris')::date,
  'the SB keeps its source and its season');

-- A date typed by the admin is a change.
select lives_ok($$select admin_set_athlete_record(
  'a3370000-0000-0000-0000-000000000001', '100 m', 'sb', '10.40', 10.40, (now() at time zone 'Europe/Paris')::date)$$,
  'an admin dates the SB');
select is(pg_temp.record('sb'), '10.40 admin ' || (now() at time zone 'Europe/Paris')::date, 'it is then the team''s');

-- So is another mark, even without a date.
reset role;
update athlete_records set source = 'start_list'
where athlete_id = 'a3370000-0000-0000-0000-000000000001' and kind = 'sb';
set local role authenticated;
select lives_ok($$select admin_set_athlete_record(
  'a3370000-0000-0000-0000-000000000001', '100 m', 'sb', '10.35', 10.35, null)$$,
  'an admin changes the SB');
select is(pg_temp.record('sb'), '10.35 admin -', 'the new mark is the team''s');

select * from finish();
rollback;
