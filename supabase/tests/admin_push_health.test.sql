-- pgTAP: the failed free sends of the admin count in « Santé de l'app » (#2107). The Edge Function
-- push-notifications writes one job_runs row per run with every device that refused a
-- notification, free sends included (supabase/functions/_shared/push.test.ts), and adds the free
-- send's own failures to admin_pushes.failed. admin_job_runs() sums them for the « Notifications »
-- line: numbers only, read by the admin only. The local database may hold other runs: compared
-- before and after. Rolled back at the end.
begin;
select plan(7);

insert into auth.users (id, email) values
  ('ad210700-0000-0000-0000-000000000001', 'admin-push-health@example.test'),
  ('ad210700-0000-0000-0000-000000000002', 'player-push-health@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('ad210700-0000-0000-0000-000000000001', 'Admin Envoi', now(), true),
  ('ad210700-0000-0000-0000-000000000002', 'Joueur Envoi', now(), false);
insert into admin_pushes (id, created_by, title, message, link, target, send_at) values
  ('ad210700-0000-0000-0000-0000000000aa', 'ad210700-0000-0000-0000-000000000001',
   'Finale ce soir', 'Pronos avant 21 h', '/competitions', 'all', now() - interval '1 minute');

create temp table before_week as
  select coalesce(sum(failed), 0)::bigint as failed
  from job_runs
  where job = 'push-notifications' and started_at >= now() - interval '7 days';
grant select on before_week to authenticated;

-- What the Edge Function writes after a run where 3 devices refused the free send.
select private.admin_push_failed('[{"ref": "push:ad210700-0000-0000-0000-0000000000aa", "failed": 3}]');
insert into job_runs (job, started_at, result, done, failed)
values ('push-notifications', now(), 'ok', 2, 3);

select is((select failed from admin_pushes where id = 'ad210700-0000-0000-0000-0000000000aa'), 3,
  'the free send keeps its own failures');

-- The admin reads them in the health of the app.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ad210700-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select failed_week from admin_job_runs() where job = 'push-notifications'),
  (select failed + 3 from before_week),
  'the devices that refused a free send count in the failed notifications of the week');
select is((select failed from admin_job_runs() where job = 'push-notifications'), 3,
  'and in the last run');

-- A player cannot read them, a visitor cannot call the function.
select set_config('request.jwt.claims',
  '{"sub":"ad210700-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_job_runs()$$, '42501', null,
  'a player cannot read the failed sends');
select throws_ok($$select * from admin_pushes$$, '42501', null,
  'a player cannot read the sends directly');
reset role;
select ok(not has_function_privilege('anon', 'admin_job_runs()', 'execute'),
  'a visitor cannot read the failed sends');

-- Numbers only: no player, no device address.
select is(
  (select array_agg(attname::text order by attname)
   from (select unnest(proargnames) as attname, unnest(proargmodes) as mode
         from pg_proc where oid = 'admin_job_runs()'::regprocedure) a
   where mode = 't'),
  array['done', 'done_week', 'failed', 'failed_week', 'finished_at', 'job', 'result', 'started_at'],
  'the health gives counts, dates and a result, never a player or a device');

select * from finish();
rollback;
