-- #1298 (v0.40): the devices an admin signed in from. Only a non-reversible fingerprint of the
-- user-agent and platform is kept, never the IP address. A device never seen for this admin is a
-- security line in the admin log, flagged `new_device`.

create table admin_devices (
  admin_id    uuid not null references profiles(id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  primary key (admin_id, fingerprint)
);
alter table admin_devices enable row level security;
-- Readable by an admin who passed the second factor; written only by admin_record_sign_in.
create policy admin_read on admin_devices for select to authenticated using (is_admin());
revoke all on admin_devices from anon, authenticated;
grant select on admin_devices to authenticated;

-- Called once the second factor is validated. Notes the device, writes the `admin_sign_in` line
-- and returns true when the device is new for this admin.
create function admin_record_sign_in(p_fingerprint text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_new boolean;
begin
  if not is_admin() or auth.uid() is null then
    raise exception 'only an admin records a sign-in' using errcode = '42501';
  end if;
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid device' using errcode = '22023';
  end if;
  insert into admin_devices (admin_id, fingerprint) values (auth.uid(), p_fingerprint)
    on conflict (admin_id, fingerprint) do update set last_seen = now()
    returning (xmax = 0) into v_new;
  perform private.log_admin_change('admin_sign_in', null,
    jsonb_build_object('new_device', v_new), null, null, false);
  return v_new;
end $$;
revoke execute on function admin_record_sign_in(text) from public, anon;
grant execute on function admin_record_sign_in(text) to authenticated;
