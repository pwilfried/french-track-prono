-- #1315: during a season, a new account of the Témoin d'or waits for the next season (mock-up
-- boards/1315), unless « Corriger une erreur ». The pick is kept in trophy_settings with the season
-- it starts; until then the draw and the back-office keep the current account. The trophy roll
-- also gives the player and the league of each line, for the filter and « Exclure » (#1316).

alter table trophy_settings
  add column pending_witness_id uuid references profiles(id) on delete set null,
  add column pending_from int check (pending_from between 2000 and 2100),
  add check ((pending_witness_id is null) = (pending_from is null));

-- The account of the Témoin d'or for a season: the one waiting once its season has come.
create function private.trophy_witness_for(p_season int) returns uuid
language sql stable security definer set search_path = public as $$
  select case when s.pending_from is not null and p_season >= s.pending_from
              then s.pending_witness_id else s.witness_id end
  from trophy_settings s
$$;
revoke execute on function private.trophy_witness_for(int) from public, anon, authenticated;

-- The season of today, in Paris.
create function private.season_today() returns int
language sql stable set search_path = public as $$
  select season_of((now() at time zone 'Europe/Paris')::date)
$$;
revoke execute on function private.season_today() from public, anon, authenticated;

-- A pick whose season has come becomes the current account (called before any change).
create function private.settle_trophy_witness() returns void
language sql security definer set search_path = public as $$
  update trophy_settings
  set witness_id = pending_witness_id, pending_witness_id = null, pending_from = null
  where id and pending_from is not null and pending_from <= private.season_today();
$$;
revoke execute on function private.settle_trophy_witness() from public, anon, authenticated;

-- The pseudo of the account of the current season, null when none is set.
create or replace function admin_trophy_witness() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy settings' using errcode = '42501';
  end if;
  return (select p.pseudo from profiles p
          where p.id = private.trophy_witness_for(private.season_today()));
end $$;

-- The account waiting for the next season, with the season it starts; no row when none waits.
create function admin_trophy_witness_pending() returns table (pseudo text, from_season int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy settings' using errcode = '42501';
  end if;
  return query
  select p.pseudo, s.pending_from
  from trophy_settings s join profiles p on p.id = s.pending_witness_id
  where s.pending_from > private.season_today();
end $$;
revoke execute on function admin_trophy_witness_pending() from public, anon;
grant execute on function admin_trophy_witness_pending() to authenticated;

-- Picks the account of the Témoin d'or among the team. Returns 'saved' (changed at once: no
-- account yet, or p_correct), 'pending' (waits for the next season), 'unchanged' or 'not_team'.
-- Each change is logged; picking the current account again drops the one waiting.
drop function admin_pick_trophy_witness(uuid, boolean);
create function admin_pick_trophy_witness(p_user uuid, p_correct boolean default false)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_before uuid;
  v_waiting uuid;
  v_next int;
begin
  if not is_admin() then
    raise exception 'only an admin sets the trophy settings' using errcode = '42501';
  end if;
  if not exists (select 1 from profiles where id = p_user and is_admin) then
    return 'not_team';
  end if;
  perform private.settle_trophy_witness();
  select witness_id, pending_witness_id into v_before, v_waiting from trophy_settings;
  if v_before is null or coalesce(p_correct, false) then
    if v_before is not distinct from p_user and v_waiting is null then
      return 'unchanged';
    end if;
    update trophy_settings
    set witness_id = p_user, pending_witness_id = null, pending_from = null where id;
    perform private.log_admin_action('set_trophy_witness', null,
      jsonb_build_object('before', v_before, 'after', p_user,
                         'correction', coalesce(p_correct, false)));
    return 'saved';
  end if;
  if v_before = p_user then
    if v_waiting is null then
      return 'unchanged';
    end if;
    update trophy_settings set pending_witness_id = null, pending_from = null where id;
    perform private.log_admin_action('set_trophy_witness', null,
      jsonb_build_object('before', v_before, 'after', p_user, 'dropped', v_waiting));
    return 'unchanged';
  end if;
  if v_waiting is not distinct from p_user then
    return 'pending';
  end if;
  v_next := private.season_today() + 1;
  update trophy_settings set pending_witness_id = p_user, pending_from = v_next where id;
  perform private.log_admin_action('set_trophy_witness', null,
    jsonb_build_object('before', v_before, 'after', p_user, 'from_season', v_next));
  return 'pending';
end $$;
revoke execute on function admin_pick_trophy_witness(uuid, boolean) from public, anon;
grant execute on function admin_pick_trophy_witness(uuid, boolean) to authenticated;

-- The pseudo setter (#807, team only since 20261224190000): a change is immediate, so it drops
-- the account waiting.
create or replace function admin_set_trophy_witness(p_pseudo text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not is_admin() then
    raise exception 'only an admin sets the trophy settings' using errcode = '42501';
  end if;
  if coalesce(btrim(p_pseudo), '') = '' then
    update trophy_settings
    set witness_id = null, pending_witness_id = null, pending_from = null where id;
    return 'cleared';
  end if;
  select id into v_user from profiles
  where lower(pseudo) = lower(btrim(p_pseudo)) and is_admin;
  if v_user is null then
    return 'unknown';
  end if;
  update trophy_settings
  set witness_id = v_user, pending_witness_id = null, pending_from = null where id;
  return 'saved';
end $$;

-- The trophies of a season with their winner and league; p_league narrows to one league.
drop function admin_trophy_roll(int);
create function admin_trophy_roll(p_season int, p_league uuid default null)
returns table (id uuid, user_id uuid, pseudo text, kind text, metal text, league_id uuid,
               league_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy roll' using errcode = '42501';
  end if;
  return query
  select t.id, t.user_id, p.pseudo, t.kind, t.metal, t.league_id, t.league_name
  from trophies t join profiles p on p.id = t.user_id
  where t.season = p_season and (p_league is null or t.league_id = p_league)
  order by array_position(array['general', 'league', 'manager', 'chrono', 'record', 'witness'],
                          t.kind),
           array_position(array['gold', 'silver', 'bronze'], t.metal), p.pseudo
  limit 200;
end $$;
revoke execute on function admin_trophy_roll(int, uuid) from public, anon;
grant execute on function admin_trophy_roll(int, uuid) to authenticated;

-- The leagues that won trophies in a season, for the filter of the roll.
create function admin_trophy_leagues(p_season int) returns table (league_id uuid, league_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy roll' using errcode = '42501';
  end if;
  return query
  select distinct on (t.league_id) t.league_id, t.league_name
  from trophies t
  where t.season = p_season and t.league_id is not null
  order by t.league_id, t.awarded_at desc;
end $$;
revoke execute on function admin_trophy_leagues(int) from public, anon;
grant execute on function admin_trophy_leagues(int) to authenticated;

-- As in 20261224140000_ranking_exclusions.sql, with the account of the season drawn.
create or replace function admin_trophy_facts(p_season integer)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin draws the trophies' using errcode = '42501';
  end if;
  with season_competitions as (
    select lc.league_id, lc.competition_id, lc.added_at, c.slug, c.ends_on
    from league_competitions lc join competitions c on c.id = lc.competition_id
    where season_of(c.ends_on) = p_season
  ),
  league_json as (
    select jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'closed', l.closed_at is not null,
      'members', private.league_member_periods(l.id),
      'competitions', (select jsonb_agg(jsonb_build_object('slug', sc.slug, 'ends_on', sc.ends_on,
                                                           'added_at', sc.added_at)
                                        order by sc.ends_on, sc.slug)
                       from season_competitions sc where sc.league_id = l.id),
      'families', coalesce((select jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)
                                             order by f.family)
                            from league_families f where f.league_id = l.id), '[]'::jsonb),
      'jokers', coalesce((select jsonb_agg(jsonb_build_object(
                                  'user_id', jp.user_id,
                                  'event_id', jp.event_id,
                                  'kind', jp.kind,
                                  'target_id', jp.target_id,
                                  'mark', jp.mark,
                                  'played_at', jp.played_at,
                                  'missed', private.joker_given_back(jp.league_id, jp.user_id,
                                                                     jp.event_id, jp.kind))
                                           order by jp.event_id, jp.user_id)
                          from league_joker_plays jp join events e on e.id = jp.event_id
                          where jp.league_id = l.id
                            and exists (select 1 from season_competitions sc
                                        where sc.league_id = l.id
                                          and sc.competition_id = e.competition_id)),
                         '[]'::jsonb)
    ) as j
    from leagues l
    where exists (select 1 from season_competitions sc where sc.league_id = l.id)
  )
  select jsonb_build_object(
    'witness_id', private.trophy_witness_for(p_season),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on)
                       order by c.ends_on, c.slug)
      from competitions c
      where season_of(c.ends_on) = p_season), '[]'::jsonb),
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
      where season_of((h.ended_at at time zone 'Europe/Paris')::date) = p_season), '[]'::jsonb),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'league_id', x.league_id)
                       order by x.league_id nulls first, x.user_id)
      from ranking_exclusions x where x.season = p_season), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;
