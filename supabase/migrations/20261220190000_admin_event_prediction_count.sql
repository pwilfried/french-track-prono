-- #1611: the admin checklist of an event shows how many players predicted it, before the lock too
-- (RLS hides the predictions of others until then). One count, admin only (is_admin(), second
-- factor included): no prediction is read, only counted.
create function admin_event_prediction_count(p_event uuid) returns integer
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can count the predictions of an event' using errcode = '42501';
  end if;
  return (select count(*)::integer from predictions where event_id = p_event);
end $$;
revoke execute on function admin_event_prediction_count(uuid) from public, anon;
