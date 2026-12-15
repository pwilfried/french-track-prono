-- A competition forced « À la une » by an admin (#1304). At most one; it counts until the
-- competition ends (the app ignores it after), then the nearest competition is shown again.
alter table competitions add column featured boolean not null default false;
create unique index competitions_one_featured on competitions (featured) where featured;

-- Forces a competition to the front, or lets go of the forced one (null). A draft cannot be
-- forced (players do not see it, #1305): it is refused as unknown until published. Logged with the slug
-- before and after in the history.
create function admin_set_featured_competition(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before text;
begin
  if not is_admin() then
    raise exception 'only an admin can feature a competition' using errcode = '42501';
  end if;
  if p_slug is not null and not exists (select 1 from competitions where slug = p_slug and not is_draft) then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  select slug into v_before from competitions where featured;
  update competitions set featured = false where featured;
  if p_slug is not null then
    update competitions set featured = true where slug = p_slug;
  end if;
  perform private.log_admin_change('edit_competition', null,
    jsonb_build_object('competition', coalesce(p_slug, v_before), 'featured', true),
    jsonb_build_object('featured', v_before), jsonb_build_object('featured', p_slug), false);
end $$;

revoke execute on function admin_set_featured_competition(text) from public, anon;
grant execute on function admin_set_featured_competition(text) to authenticated, service_role;
