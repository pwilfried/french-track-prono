-- #2113: a free push linked to "/\evil.test" passed the check (starts with "/", not with "//"),
-- and a browser resolves it to https://evil.test/. A free push now links only to one of the four
-- pages the back-office offers (PUSH_DESTINATIONS, src/domain/admin-push.ts): keep both in step.

update admin_pushes set link = '/communaute'
where link not in ('/communaute', '/', '/competitions', '/ligues');

alter table admin_pushes drop constraint admin_pushes_link_check;
alter table admin_pushes add constraint admin_pushes_link_check
  check (link in ('/communaute', '/', '/competitions', '/ligues'));

-- As in 20261221210000_admin_push.sql, the link checked against the four pages.
create or replace function admin_schedule_push(p_title text, p_message text, p_link text, p_target text,
                                               p_target_id uuid, p_test boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_message text := btrim(coalesce(p_message, ''));
  v_link text := btrim(coalesce(p_link, ''));
  v_test boolean := coalesce(p_test, false);
begin
  if not is_admin() then
    raise exception 'only an admin sends a notification' using errcode = '42501';
  end if;
  if char_length(v_title) not between 1 and 40 or char_length(v_message) not between 1 and 120
     or v_link not in ('/communaute', '/', '/competitions', '/ligues')
     or p_target not in ('all', 'league', 'competition')
     or (p_target = 'all') <> (p_target_id is null)
     -- No emoji in a notification (#1851).
     or v_title ~ '[\U0001F000-\U0001FAFF\u2600-\u27BF]'
     or v_message ~ '[\U0001F000-\U0001FAFF\u2600-\u27BF]'
     or (p_target = 'league' and not exists (select 1 from leagues where id = p_target_id))
     or (p_target = 'competition' and not exists (select 1 from competitions where id = p_target_id)) then
    raise exception 'invalid notification' using errcode = '22023';
  end if;
  -- Two requests at once cannot both pass the daily limit.
  perform pg_advisory_xact_lock(hashtext('admin_push'));
  if not v_test and exists (
       select 1 from admin_pushes a
       where not a.test and a.cancelled_at is null
         and (a.created_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date) then
    raise exception 'daily limit reached' using errcode = '53400';
  end if;
  insert into admin_pushes (created_by, title, message, link, target, target_id, test, send_at)
  values (auth.uid(), v_title, v_message, v_link, p_target, p_target_id, v_test,
          case when v_test then now() else now() + interval '10 seconds' end)
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function admin_schedule_push(text, text, text, text, uuid, boolean) from public, anon;
grant execute on function admin_schedule_push(text, text, text, text, uuid, boolean) to authenticated;
