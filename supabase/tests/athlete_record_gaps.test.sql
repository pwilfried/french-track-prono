-- pgTAP (#1319): a PR typed by the admin is never replaced by Wikidata; a different value read is
-- kept as a gap, read by the admin only, and settled by the admin: keep (no more alert while the
-- value read does not change), take (the value read replaces it), reopen (undo). Rolled back.
begin;
select plan(19);

insert into auth.users (id, email) values
  ('fcfcfcfc-0000-0000-0000-000000000001', 'player@example.test'),
  ('fcfcfcfc-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('fcfcfcfc-0000-0000-0000-000000000001', 'Joueur', now()),
  ('fcfcfcfc-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'fcfcfcfc-0000-0000-0000-000000000002';

create temp table fixture as
select (select id from athletes where slug = 'sha-carri-richardson') as sha;
grant select on fixture to authenticated, service_role;

-- The admin links Sha'Carri and types her 400 m PR (protected).
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select admin_link_athlete_wikidata((select sha from fixture), 'Q300');
select admin_set_athlete_record((select sha from fixture), '400 m', 'pr', '55.12', 55.12, '2026-06-01');

-- The script reads another value.
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select ok(not admin_wikidata_save_record((select sha from fixture), 'Q300', '400 m', '55.40', 55.40, '2026-07-01', 'Meeting'),
  'a Wikidata PB is not written over a manual PR');
select results_eq(
  $$select r.mark, r.verified, r.source, g.mark, g.source, g.settled
    from athlete_records r join athlete_record_gaps g using (athlete_id, discipline, kind)
    where r.athlete_id = (select sha from fixture) and r.discipline = '400 m' and r.kind = 'pr'$$,
  $$values ('55.12', true, 'admin', '55.40', 'wikidata', null::text)$$,
  'the manual PR stays and the different value read is kept as an open gap');

-- A player.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from athlete_record_gaps), 0, 'a player reads no gap');
select throws_ok($$select admin_settle_record_gap((select sha from fixture), '400 m', 'pr', 'take')$$,
  '42501', null, 'a player cannot settle a gap');
select throws_ok($$update athlete_record_gaps set settled = 'kept'$$, '42501', null,
  'a player cannot write a gap');

-- Nobody signed in.
reset role;
set local role anon;
select throws_ok($$select count(*) from athlete_record_gaps$$, '42501', null, 'a visitor reads no gap');
select throws_ok($$select admin_settle_record_gap((select sha from fixture), '400 m', 'pr', 'keep')$$,
  '42501', null, 'a visitor cannot settle a gap');

-- The admin.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from athlete_record_gaps where settled is null), 1, 'the admin reads the open gap');
select throws_ok($$select admin_settle_record_gap((select sha from fixture), '400 m', 'pr', 'drop')$$,
  '22023', null, 'an unknown choice is refused');

select ok(admin_settle_record_gap((select sha from fixture), '400 m', 'pr', 'keep'), 'the admin keeps the manual PR');
select ok(not admin_settle_record_gap((select sha from fixture), '400 m', 'pr', 'keep'), 'a gap is settled once');

-- The script reads the same value again: still kept; then another value: open again.
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select admin_wikidata_save_record((select sha from fixture), 'Q300', '400 m', '55.40', 55.40, '2026-07-01', 'Meeting');
select is((select settled from athlete_record_gaps where athlete_id = (select sha from fixture)), 'kept',
  'a kept gap gives no alert while the value read does not change');
select admin_wikidata_save_record((select sha from fixture), 'Q300', '400 m', '55.30', 55.30, '2026-08-01', 'Meeting');
select results_eq(
  $$select mark, settled from athlete_record_gaps where athlete_id = (select sha from fixture)$$,
  $$values ('55.30', null::text)$$,
  'a kept gap opens again when the value read changes');

-- The admin takes the value read, then undoes it.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select ok(admin_settle_record_gap((select sha from fixture), '400 m', 'pr', 'take'), 'the admin takes the value read');
select results_eq(
  $$select mark, record_date, verified, source from athlete_records
    where athlete_id = (select sha from fixture) and discipline = '400 m' and kind = 'pr'$$,
  $$values ('55.30', date '2026-08-01', false, 'wikidata')$$,
  'the value read replaces the manual PR and follows its source again');
select ok(admin_settle_record_gap((select sha from fixture), '400 m', 'pr', 'reopen'), 'the admin undoes the take');
select results_eq(
  $$select r.mark, r.record_date, r.verified, r.source, g.settled
    from athlete_records r join athlete_record_gaps g using (athlete_id, discipline, kind)
    where r.athlete_id = (select sha from fixture) and r.discipline = '400 m' and r.kind = 'pr'$$,
  $$values ('55.12', date '2026-06-01', true, 'admin', null::text)$$,
  'undoing the take puts the manual PR back and the gap open');

-- The admin types the value read: no gap any more.
select admin_set_athlete_record((select sha from fixture), '400 m', 'pr', '55.30', 55.30, '2026-08-01');
select is((select count(*)::int from athlete_record_gaps where athlete_id = (select sha from fixture)), 0,
  'typing the value read clears the gap');

-- The same value read on a manual PR makes no gap.
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select admin_wikidata_save_record((select sha from fixture), 'Q300', '400 m', '55.30', 55.30, '2026-08-01', null);
select is((select count(*)::int from athlete_record_gaps where athlete_id = (select sha from fixture)), 0,
  'the same value read on a manual PR is no gap');

select * from finish();
rollback;
