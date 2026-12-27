-- #2301: the admins are told by push of the work that waits in the back-office, as grouped
-- messages (kind 'admin_alert' of reminder_log, neither limited nor counted by the daily cap):
-- - the results left to enter: the morning after an evening, one message for all of them (ref
--   'results:<evening>'). A new one only after a newer evening;
-- - the reports: at once when the first one arrives, then one message a day while some wait (ref
--   'reports:<day>'), counted as the queue of the back-office counts them.
-- To each admin with a device, once each. Never between 23:00 and 8:00 in Paris: nothing here is
-- worth a night (the players' reminders have no quiet hours, #1982). The payload only holds
-- numbers: a locked screen shows it. Off in pre-production, as the alert of a final (#1284).
create function private.admin_work_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  with admins as (
    select p.id
    from profiles p
    where p.is_admin and p.blocked_at is null
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
      and (select admin_alerts from private.push_settings)
      and extract(hour from p_now at time zone 'Europe/Paris') between 8 and 22
  ),
  -- Locked without an official result, the evening over; a cancelled event is « finished » too.
  results as (
    select count(*)::int as waiting, max(private.game_day(e.starts_at)) as evening
    from events e
    where e.lock_at <= p_now and e.status <> 'finished'
      and private.game_day(e.starts_at) < private.game_day(p_now)
  ),
  reports as (
    select count(*)::int as waiting, (p_now at time zone 'Europe/Paris')::date as evening
    from private.waiting_reports
  ),
  work as (
    select 'results' as what, r.waiting, r.evening from results r
    union all
    select 'reports', r.waiting, r.evening from reports r
  )
  select a.id, 'admin_alert'::text, w.evening, w.what || ':' || w.evening,
         jsonb_build_object('what', w.what, 'count', w.waiting)
  from admins a
  cross join work w
  where w.waiting > 0
    and not exists (select 1 from reminder_log g
                    where g.user_id = a.id and g.kind = 'admin_alert'
                      and g.ref like w.what || ':%' and g.evening >= w.evening)
$$;
revoke execute on function private.admin_work_due(timestamptz) from public, anon, authenticated;

-- private.push_judged, rewritten from its current definition: a passage not found stops the
-- migration.
do $$
declare
  v_def text := pg_get_functiondef('private.push_judged(timestamptz)'::regprocedure);
  v_was text := 'select * from private.admin_alert_due(p_now)';
begin
  if (length(v_def) - length(replace(v_def, v_was, ''))) / length(v_was) <> 1 then
    raise exception 'passage not found once in private.push_judged';
  end if;
  execute replace(v_def, v_was, v_was || '
          union all
          select * from private.admin_work_due(p_now)');
end $$;
