-- #1305: a competition created in the back-office is a draft. Players and visitors see nothing of
-- it (the competition, its events, start lists, entered athletes and odds) and cannot predict it
-- until an admin publishes it. Admins read drafts with their session (is_admin()).
-- The existing competitions are published: the column defaults to false.

alter table competitions add column is_draft boolean not null default false;

-- Reads. Two policies each: the published rows for everyone, every row for an admin. The admin one
-- is for `authenticated` only: a visitor cannot execute is_admin(). `(select is_admin())` runs once
-- per query, not once per row.
drop policy read_all on competitions;
create policy read_published on competitions for select to anon, authenticated
  using (not is_draft);
create policy admin_read_drafts on competitions for select to authenticated
  using ((select is_admin()));

drop policy read_all on events;
create policy read_published on events for select to anon, authenticated
  using (exists (select 1 from competitions c where c.id = competition_id and not c.is_draft));
create policy admin_read_drafts on events for select to authenticated
  using ((select is_admin()));

-- Admins already read every start list through admin_write (for all).
drop policy read_all on entries;
create policy read_published on entries for select to anon, authenticated
  using (exists (select 1 from events e join competitions c on c.id = e.competition_id
                 where e.id = event_id and not c.is_draft));

drop policy read_all on event_odds;
create policy read_published on event_odds for select to anon, authenticated
  using (exists (select 1 from events e join competitions c on c.id = e.competition_id
                 where e.id = event_id and not c.is_draft));
create policy admin_read_drafts on event_odds for select to authenticated
  using ((select is_admin()));

drop policy read_all on competition_athletes;
create policy read_published on competition_athletes for select to anon, authenticated
  using (exists (select 1 from competitions c where c.id = competition_id and not c.is_draft));
create policy admin_read_drafts on competition_athletes for select to authenticated
  using ((select is_admin()));

-- No prediction on a draft: the prediction trigger, the reminders and the push alerts all ask
-- is_predictable().
create or replace function is_predictable(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select e.round = 'final'
     and not c.is_draft
     and not exists (select 1 from events r where r.parent_id = e.id and r.status <> 'finished')
     and (not c.odds_enabled or exists (select 1 from event_odds o where o.event_id = e.id))
  from events e join competitions c on c.id = e.competition_id where e.id = p_event
$$;

-- A competition created in the back-office plays with odds and starts as a draft.
create or replace function admin_create_competition(
  p_slug text, p_name text, p_scope text, p_city text, p_country text,
  p_starts_on date, p_ends_on date, p_venue text default 'outdoor'
) returns text language plpgsql security definer set search_path = public as $$
declare
  candidate text := p_slug;
  n int := 1;
begin
  if not is_admin() then
    raise exception 'only an admin can create a competition' using errcode = '42501';
  end if;
  while exists (select 1 from competitions where slug = candidate) loop
    n := n + 1;
    candidate := p_slug || '-' || n;
  end loop;
  insert into competitions (slug, name, scope, venue, city, country_code, starts_on, ends_on, odds_enabled,
                            is_draft)
  values (candidate, p_name, p_scope, coalesce(p_venue, 'outdoor'), nullif(p_city, ''),
          nullif(upper(p_country), ''), p_starts_on, p_ends_on, true, true);
  perform private.log_admin_action('edit_competition', null,
    jsonb_build_object('competition', candidate, 'name', p_name));
  return candidate;
end $$;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- The admin publishes a draft; the admin log keeps it. Publishing a published competition does
-- nothing. Error codes: 42501 not an admin, FT004 unknown competition.
create function admin_publish_competition(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if not is_admin() then
    raise exception 'only an admin can publish a competition' using errcode = '42501';
  end if;
  if not exists (select 1 from competitions where slug = p_slug) then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  update competitions set is_draft = false where slug = p_slug and is_draft returning name into v_name;
  if found then
    perform private.log_admin_action('publish_competition', null,
      jsonb_build_object('competition', p_slug, 'name', v_name));
  end if;
end $$;

revoke execute on function admin_publish_competition(text) from public, anon;
grant execute on function admin_publish_competition(text) to authenticated, service_role;
