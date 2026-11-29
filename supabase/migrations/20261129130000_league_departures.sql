-- #1202 (v0.33): a member who leaves a prediction league, or whom its creator removes, keeps their
-- points and their place in its ranking. Rules of the owner (23 and 29 Nov 2026):
-- - the row of a member who leaves is kept, with `left_at`: their league ranking counts the events
--   locked between their arrival and their departure; they no longer count in the member cap, no
--   longer get the league's notifications, challenges or trash talk;
-- - the creator removes a member (never themself): same effect, it frees a place; the admin of
--   the back-office removes the same way;
-- - coming back takes the same row: the absence is kept in `league_member_absences` and its events
--   do not count; a removed member comes back with the code, the creator may change it;
-- - a league can be joined as long as one of its events is still to predict (the cap kept): the
--   newcomer only counts the events locked after their arrival (#376). It replaces #780, where a
--   league that had started was closed. The official league stays open (#553).
-- - a departure is a moment of the league's feed, without any push notification.
--
-- The table becomes `league_memberships` (every member, gone or not) and `league_members` a view of
-- the members present: every function, rule and count written on `league_members` keeps meaning
-- « the members present » (cap, notifications, challenges, trash talk, row level security).
-- Error codes: 42501 not signed in / not the creator, P0002 unknown member, 2BP01 the creator
-- cannot leave nor be removed (hand the league over first), FT032 nothing left to predict.

alter table league_members rename to league_memberships;
alter table league_memberships
  add column left_at timestamptz,
  -- Removed by the creator or the admin rather than gone of their own accord.
  add column removed boolean not null default false,
  add constraint league_memberships_removed_has_left check (not removed or left_at is not null);

create view league_members with (security_invoker = true) as
  select league_id, user_id, role, joined_at from league_memberships where left_at is null;
grant select, insert, update, delete on league_members to authenticated, service_role;

-- The past absences of the members who came back: the events locked meanwhile do not count.
create table league_member_absences (
  league_id uuid not null,
  user_id   uuid not null,
  left_at   timestamptz not null,
  back_at   timestamptz not null check (back_at >= left_at),
  primary key (league_id, user_id, left_at),
  foreign key (league_id, user_id) references league_memberships (league_id, user_id)
    on delete cascade
);
alter table league_member_absences enable row level security;
create policy members_read on league_member_absences for select to authenticated
  using (is_league_member(league_id));
revoke insert, update, delete, truncate on league_member_absences from anon, authenticated;

-- A departure is told in the feed (« a quitté la ligue », « ne fait plus partie de la ligue »).
alter table league_moments drop constraint league_moments_kind_check;
alter table league_moments add constraint league_moments_kind_check
  check (kind in ('perfect_podium', 'new_leader', 'duel_result', 'mercato_win', 'badge', 'streak',
                  'trophy', 'member_left'));

-- Marks a member present as gone and tells it in the feed.
create function private.mark_league_departure(p_league uuid, p_user uuid, p_removed boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_at timestamptz := now();
begin
  update league_memberships set left_at = v_at, removed = p_removed
  where league_id = p_league and user_id = p_user and left_at is null;
  insert into league_moments (league_id, key, kind, user_id, data, happened_at)
  values (p_league, 'member_left:' || p_user || ':' || extract(epoch from v_at)::bigint,
          'member_left', p_user, jsonb_build_object('removed', p_removed), v_at)
  on conflict (league_id, key) do nothing;
end $$;
revoke execute on function private.mark_league_departure(uuid, uuid, boolean)
  from public, anon, authenticated;

-- The member leaves; the creator cannot while someone else is in it (2BP01), and alone deletes it.
create or replace function leave_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if exists (select 1 from leagues where id = p_league and owner_id = auth.uid()) then
    if exists (select 1 from league_members where league_id = p_league and user_id <> auth.uid()) then
      raise exception 'hand the league over first' using errcode = '2BP01';
    end if;
    delete from leagues where id = p_league;
  else
    perform private.mark_league_departure(p_league, auth.uid(), false);
  end if;
end $$;

-- The creator removes a member present (#1202): their points stay, a place frees up.
create function remove_league_member(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null
     or not exists (select 1 from leagues where id = p_league and owner_id = auth.uid()) then
    raise exception 'only the creator removes a member' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'the creator cannot be removed' using errcode = '2BP01';
  end if;
  if not exists (select 1 from league_members where league_id = p_league and user_id = p_user) then
    raise exception 'unknown member' using errcode = 'P0002';
  end if;
  perform private.mark_league_departure(p_league, p_user, true);
end $$;
revoke execute on function remove_league_member(uuid, uuid) from public, anon;
grant execute on function remove_league_member(uuid, uuid) to authenticated;

-- The admin of the back-office removes the same way: the points stay.
create or replace function admin_remove_league_member(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_owner uuid;
  v_pseudo text;
begin
  if not is_admin() then
    raise exception 'only an admin removes a member' using errcode = '42501';
  end if;
  select name, owner_id into v_name, v_owner from leagues where id = p_league;
  select pseudo into v_pseudo from profiles where id = p_user;
  if v_name is null or v_pseudo is null
     or not exists (select 1 from league_members where league_id = p_league and user_id = p_user) then
    raise exception 'unknown member' using errcode = 'P0002';
  end if;
  if v_owner = p_user then
    raise exception 'the owner cannot be removed' using errcode = '2BP01';
  end if;
  perform private.mark_league_departure(p_league, p_user, true);
  perform private.log_admin_action('moderate_league', null,
    jsonb_build_object('league', p_league, 'name', v_name, 'action', 'remove_member',
                       'player', p_user, 'pseudo', v_pseudo));
end $$;

-- The creator changes the invite code: the old one no longer lets anyone in. Returns the new code.
create function regenerate_league_code(p_league uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if auth.uid() is null
     or not exists (select 1 from leagues where id = p_league and owner_id = auth.uid()
                    and not is_official) then
    raise exception 'only the creator changes the code' using errcode = '42501';
  end if;
  update leagues set invite_code = new_invite_code() where id = p_league
  returning invite_code into v_code;
  return v_code;
end $$;
revoke execute on function regenerate_league_code(uuid) from public, anon;
grant execute on function regenerate_league_code(uuid) to authenticated;

-- True while the league has an event still to predict: an event not locked yet, a competition
-- whose events are not announced yet, or no competition yet (its creator adds one).
create function private.league_has_event_to_predict(p_league uuid)
returns boolean language sql stable set search_path = public as $$
  select not exists (select 1 from league_competitions lc where lc.league_id = p_league)
      or exists (
        select 1 from league_competitions lc
        where lc.league_id = p_league
          and (exists (select 1 from events e where e.competition_id = lc.competition_id
                       and e.lock_at > now())
               or not exists (select 1 from events e where e.competition_id = lc.competition_id))
      )
$$;
revoke execute on function private.league_has_event_to_predict(uuid)
  from public, anon, authenticated;

-- How many events of the league are locked: a league with some is « Déjà lancée ».
create function private.league_locked_events(p_league uuid)
returns bigint language sql stable set search_path = public as $$
  select count(*) from league_competitions lc
  join events e on e.competition_id = lc.competition_id
  where lc.league_id = p_league and e.lock_at <= now()
$$;
revoke execute on function private.league_locked_events(uuid) from public, anon, authenticated;

-- Shared by join_league and join_public_league. A member who left comes back on the same row.
create or replace function enter_league(p_league uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_left timestamptz;
begin
  if exists (select 1 from league_members where league_id = p_league and user_id = auth.uid()) then
    return p_league;
  end if;
  if (select not is_official from leagues where id = p_league)
     and not private.league_has_event_to_predict(p_league) then
    raise exception 'nothing left to predict' using errcode = 'FT032';
  end if;
  if (select not is_official from leagues where id = p_league)
     and (select count(*) from league_members where league_id = p_league)
         >= (select case when is_public then 200 else 50 end from leagues where id = p_league) then
    raise exception 'league full' using errcode = '54000';
  end if;
  select left_at into v_left from league_memberships
  where league_id = p_league and user_id = auth.uid();
  if v_left is null then
    insert into league_members (league_id, user_id) values (p_league, auth.uid());
  else
    if is_blocked(auth.uid()) then
      raise exception 'account blocked' using errcode = 'FT014';
    end if;
    insert into league_member_absences (league_id, user_id, left_at, back_at)
    values (p_league, auth.uid(), v_left, now());
    update league_memberships set left_at = null, removed = false
    where league_id = p_league and user_id = auth.uid();
  end if;
  return p_league;
end $$;

-- A member who left of their own accord comes back in one tap, without the code; a removed member
-- needs the code (P0002 otherwise). Same rules as entering: cap, an event to predict.
create function rejoin_league(p_league uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from league_memberships where league_id = p_league
                 and user_id = auth.uid() and (left_at is null or not removed)) then
    raise exception 'not a former member' using errcode = 'P0002';
  end if;
  return enter_league(p_league);
end $$;
revoke execute on function rejoin_league(uuid) from public, anon;
grant execute on function rejoin_league(uuid) to authenticated;

-- The leagues the player left of their own accord, to come back to (#1202).
create function my_left_leagues()
returns table (league_id uuid, name text, left_at timestamptz)
language sql stable security definer set search_path = public as $$
  select l.id, l.name, m.left_at
  from league_memberships m join leagues l on l.id = m.league_id
  where m.user_id = auth.uid() and m.left_at is not null and not m.removed
  order by m.left_at desc
$$;
revoke execute on function my_left_leagues() from public, anon;
grant execute on function my_left_leagues() to authenticated;

-- « Découvrir »: the public leagues still to predict, the started ones too (#1202, back on #780),
-- with how many of their events are locked.
drop function list_public_leagues();
create function list_public_leagues()
returns table (league_id uuid, name text, member_count bigint, competition_slugs text[],
               is_official boolean, families text[], created_at timestamptz,
               locked_events bigint)
language sql stable security definer set search_path = public as $$
  select l.id, l.name,
         (select count(*) from league_members m where m.league_id = l.id),
         coalesce((select array_agg(c.slug order by c.slug) from league_competitions lc
                   join competitions c on c.id = lc.competition_id where lc.league_id = l.id), '{}'),
         l.is_official,
         coalesce((select array_agg(f.family order by f.family) from league_families f
                   where f.league_id = l.id), '{}'),
         l.created_at,
         private.league_locked_events(l.id)
  from leagues l
  where l.is_public and (l.is_official or private.league_has_event_to_predict(l.id))
  order by l.name
$$;
revoke execute on function list_public_leagues() from public, anon;
grant execute on function list_public_leagues() to authenticated;

-- The invite page: 'member', 'open', 'nothing_left' (nothing to predict any more), or null.
create or replace function league_invite_status(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare v_league uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if (select count(*) from league_join_failures
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many wrong codes, try again later' using errcode = 'FT012';
  end if;
  select id into v_league from leagues
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if v_league is null then
    insert into league_join_failures (user_id) values (auth.uid());
    return null;
  end if;
  if exists (select 1 from league_members where league_id = v_league and user_id = auth.uid()) then
    return 'member';
  end if;
  if (select not is_official from leagues where id = v_league)
     and not private.league_has_event_to_predict(v_league) then
    return 'nothing_left';
  end if;
  return 'open';
end $$;

drop function private.league_has_started(uuid);

-- The moments and the trophies rank the members gone too, with their departure and absences.
create function private.league_member_periods(p_league uuid)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', m.user_id,
           'joined_at', m.joined_at,
           'left_at', m.left_at,
           'absences', (select coalesce(jsonb_agg(jsonb_build_object('left_at', a.left_at,
                                                                     'back_at', a.back_at)
                                                  order by a.left_at), '[]')
                        from league_member_absences a
                        where a.league_id = m.league_id and a.user_id = m.user_id),
           'counted', (select coalesce(jsonb_agg(lp.event_id), '[]')
                       from league_predictions lp
                       where lp.league_id = m.league_id and lp.user_id = m.user_id))
         order by m.joined_at, m.user_id), '[]')
  from league_memberships m where m.league_id = p_league
$$;
revoke execute on function private.league_member_periods(uuid) from public, anon, authenticated;

-- The moments rank the members gone too: only the members present get one (publish checks it).
create or replace function admin_moment_leagues(p_competition text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin publishes the moments' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id,
      'competitions', (select jsonb_agg(jsonb_build_object('slug', c.slug, 'added_at', lc.added_at))
                       from league_competitions lc join competitions c on c.id = lc.competition_id
                       where lc.league_id = l.id),
      'families', (select coalesce(jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)), '[]')
                   from league_families f where f.league_id = l.id),
      'members', private.league_member_periods(l.id),
      'jokers', (select coalesce(jsonb_agg(jsonb_build_object('user_id', jp.user_id,
                                                              'event_id', jp.event_id,
                                                              'kind', jp.kind)), '[]')
                 from league_joker_plays jp where jp.league_id = l.id)))
    from leagues l
    where exists (select 1 from league_competitions lc join competitions c on c.id = lc.competition_id
                  where lc.league_id = l.id and c.slug = p_competition)), '[]');
end $$;

-- A member gone stays in the final ranking of the season (#822, #1200).
create or replace function admin_trophy_facts(p_season integer)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin draws the trophies' using errcode = '42501';
  end if;
  with season_leagues as (
    select lc.league_id
    from league_competitions lc join competitions c on c.id = lc.competition_id
    group by lc.league_id
    having extract(year from max(c.ends_on))::int = p_season
  ),
  league_json as (
    select jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'members', private.league_member_periods(l.id),
      'competitions', (select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on,
                                                           'added_at', lc.added_at)
                                        order by c.ends_on, c.slug)
                       from league_competitions lc join competitions c on c.id = lc.competition_id
                       where lc.league_id = l.id),
      'families', coalesce((select jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)
                                             order by f.family)
                            from league_families f where f.league_id = l.id), '[]'::jsonb),
      'jokers', coalesce((select jsonb_agg(jsonb_build_object('user_id', jp.user_id,
                                                              'event_id', jp.event_id,
                                                              'kind', jp.kind)
                                           order by jp.event_id, jp.user_id)
                          from league_joker_plays jp where jp.league_id = l.id), '[]'::jsonb)
    ) as j
    from leagues l join season_leagues s on s.league_id = l.id
  )
  select jsonb_build_object(
    'witness_id', (select witness_id from trophy_settings),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on)
                       order by c.ends_on, c.slug)
      from competitions c
      where extract(year from c.ends_on)::int = p_season
         or exists (select 1 from league_competitions lc join season_leagues s using (league_id)
                    where lc.competition_id = c.id)), '[]'::jsonb),
    'leagues', coalesce((select jsonb_agg(j) from league_json), '[]'::jsonb),
    'manager', coalesce((
      select jsonb_agg(jsonb_build_object(
               'league_id', h.league_id,
               'league_name', coalesce(ml.name, ''),
               'ended_at', h.ended_at,
               'standings', (select jsonb_agg(jsonb_build_object('user_id', x ->> 'user_id',
                                                                 'rank', (x ->> 'rank')::int))
                             from jsonb_array_elements(h.standings) x))
             order by h.ended_at, h.league_id)
      from manager_honours h left join manager_leagues ml on ml.id = h.league_id
      where extract(year from h.ended_at at time zone 'Europe/Paris')::int = p_season), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;
