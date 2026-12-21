-- #1328: an announcement may be scheduled (published_at in the future), may go away by itself
-- (remove_at), and counts its views and clicks (two aggregated counters, no cookie, nobody
-- identified). The link is checked in the database: an https address or a page of the app, never
-- "//host" or "/\host" (a browser reads those as another site).
--
-- Visibility is a filter of the read policy, so nothing has to run at the publication or removal
-- time. The notification cron (private.community_due) already waits for published_at <= now() and
-- tells the players within 24 hours of it, so a scheduled announcement notifies at its time.
-- Error codes: 42501 not an admin, 22023 invalid input, P0002 unknown announcement.

alter table announcements
  add column remove_at timestamptz,
  add column views integer not null default 0 check (views >= 0),
  add column clicks integer not null default 0 check (clicks >= 0),
  add constraint announcements_remove_after_publish check (remove_at is null or remove_at > published_at);

-- Rows that exist stay as they are (they were written by the old rule).
alter table announcements add constraint announcements_link_safe
  check (link is null or (link !~ '\s' and link not like '//%' and link !~ '^/\\')) not valid;

drop policy players_read on announcements;
create policy players_read on announcements for select to authenticated
  using (is_admin() or (published_at <= now() and (remove_at is null or remove_at > now())));

drop function admin_publish_announcement(text, text, text, text, boolean);
create function admin_publish_announcement(p_kind text, p_title text, p_subtitle text,
                                           p_link text, p_notify boolean default false,
                                           p_publish_at timestamptz default null,
                                           p_remove_at timestamptz default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_at timestamptz := coalesce(p_publish_at, now());
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
begin
  if not is_admin() then
    raise exception 'only an admin publishes an announcement' using errcode = '42501';
  end if;
  if v_link is not null and (v_link ~ '\s' or v_link like '//%' or v_link ~ '^/\\'
                             or v_link = 'https://') then
    raise exception 'invalid announcement' using errcode = '22023';
  end if;
  begin
    insert into announcements (kind, title, subtitle, link, notify, published_at, remove_at)
    values (p_kind, btrim(p_title), nullif(btrim(coalesce(p_subtitle, '')), ''),
            v_link, coalesce(p_notify, false), v_at, p_remove_at)
    returning id into v_id;
  exception when check_violation then
    raise exception 'invalid announcement' using errcode = '22023';
  end;
  return v_id;
end $$;
revoke execute on function admin_publish_announcement(text, text, text, text, boolean,
  timestamptz, timestamptz) from public, anon;
grant execute on function admin_publish_announcement(text, text, text, text, boolean,
  timestamptz, timestamptz) to authenticated;

-- A player saw the announcement on their home / opened its link. Only a visible announcement
-- counts; nothing says who.
create function record_announcement_view(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  update announcements set views = views + 1
  where id = p_id and published_at <= now() and (remove_at is null or remove_at > now());
end $$;
create function record_announcement_click(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  update announcements set clicks = clicks + 1
  where id = p_id and published_at <= now() and (remove_at is null or remove_at > now());
end $$;
revoke execute on function record_announcement_view(uuid) from public, anon;
revoke execute on function record_announcement_click(uuid) from public, anon;
grant execute on function record_announcement_view(uuid) to authenticated;
grant execute on function record_announcement_click(uuid) to authenticated;
