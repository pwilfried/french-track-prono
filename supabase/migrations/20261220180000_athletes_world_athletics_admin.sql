-- #1392: the admin settles the link between an athlete and their World Athletics page, as for
-- Wikidata (#1196):
--   * link  : to a page the script proposed, or to a number typed by the admin;
--   * unlink: the athlete is searched again at the next run, without what the page gave;
--   * absent: the athlete has no page; the script never reads them again.
-- Admin only (second factor included, is_admin()); each change goes to the Historique.

alter table athletes drop constraint athletes_world_athletics_status_check;
alter table athletes add constraint athletes_world_athletics_status_check
  check (world_athletics_status in ('unknown', 'linked', 'to_review', 'absent'));

-- What came from a page no longer linked: its candidates, its unverified records, its gaps.
create function private.forget_world_athletics(p_athlete uuid, p_status text) returns void
language sql security definer set search_path = public as $$
  update athletes set world_athletics_id = null, world_athletics_status = p_status
  where id = p_athlete;
  delete from athlete_world_athletics_candidates where athlete_id = p_athlete;
  delete from athlete_record_gaps where athlete_id = p_athlete and source = 'world_athletics';
  delete from athlete_records
  where athlete_id = p_athlete and source = 'world_athletics' and not verified;
$$;
revoke execute on function private.forget_world_athletics(uuid, text) from public, anon, authenticated;

-- The admin links an athlete to a page (chosen among the candidates, or typed).
create function admin_link_athlete_world_athletics(p_athlete uuid, p_world_athletics_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_world_athletics_id is null or p_world_athletics_id !~ '^[1-9][0-9]{0,11}$' then
    raise exception 'invalid World Athletics id' using errcode = '22023';
  end if;
  if exists (select 1 from athletes
             where id = p_athlete and world_athletics_id is distinct from p_world_athletics_id) then
    perform private.forget_world_athletics(p_athlete, 'unknown');
  end if;
  -- A page linked to another athlete: the unique key refuses it (23505).
  update athletes set world_athletics_id = p_world_athletics_id, world_athletics_status = 'linked'
  where id = p_athlete;
  delete from athlete_world_athletics_candidates where athlete_id = p_athlete;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'world_athletics', p_world_athletics_id));
end $$;

-- The admin undoes the link: the athlete is searched again at the next run.
create function admin_unlink_athlete_world_athletics(p_athlete uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  perform private.forget_world_athletics(p_athlete, 'unknown');
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'world_athletics', null));
end $$;

-- The admin says the athlete has no page (none of the candidates): never read again.
create function admin_mark_athlete_absent_from_world_athletics(p_athlete uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  perform private.forget_world_athletics(p_athlete, 'absent');
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'world_athletics', 'absent'));
end $$;

revoke execute on function admin_link_athlete_world_athletics(uuid, text) from public, anon;
revoke execute on function admin_unlink_athlete_world_athletics(uuid) from public, anon;
revoke execute on function admin_mark_athlete_absent_from_world_athletics(uuid) from public, anon;
grant execute on function admin_link_athlete_world_athletics(uuid, text) to authenticated, service_role;
grant execute on function admin_unlink_athlete_world_athletics(uuid) to authenticated, service_role;
grant execute on function admin_mark_athlete_absent_from_world_athletics(uuid) to authenticated, service_role;
