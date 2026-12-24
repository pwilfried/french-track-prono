-- #1315: the back-office rewards pages. The admin reads the trophy roll of a season (palmarès),
-- the share of the active players at each level of each badge, and picks the account of the
-- Témoin d'or among the team. Every function starts by refusing a caller who is not an admin.

-- The trophies of a season with the pseudo of their winner.
create function admin_trophy_roll(p_season int)
returns table (id uuid, user_id uuid, pseudo text, kind text, metal text, league_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy roll' using errcode = '42501';
  end if;
  return query
  select t.id, t.user_id, p.pseudo, t.kind, t.metal, t.league_name
  from trophies t join profiles p on p.id = t.user_id
  where t.season = p_season
  order by array_position(array['general', 'league', 'manager', 'chrono', 'record', 'witness'],
                          t.kind),
           array_position(array['gold', 'silver', 'bronze'], t.metal), p.pseudo
  limit 200;
end $$;
revoke execute on function admin_trophy_roll(int) from public, anon;
grant execute on function admin_trophy_roll(int) to authenticated;

-- How many trophies of each kind a season has.
create function admin_trophy_counts(p_season int) returns table (kind text, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy counts' using errcode = '42501';
  end if;
  return query select t.kind, count(*) from trophies t where t.season = p_season group by t.kind;
end $$;
revoke execute on function admin_trophy_counts(int) from public, anon;
grant execute on function admin_trophy_counts(int) to authenticated;

-- For each badge, the active players (a score line at least) and how many hold each level.
create function admin_badge_levels()
returns table (badge_code text, label text, active bigint, bronze bigint, silver bigint, gold bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the badge levels' using errcode = '42501';
  end if;
  return query
  with active as (select count(distinct s.user_id) as n from score_events s)
  select b.code, b.label, (select n from active),
         count(*) filter (where ub.level = 'bronze'),
         count(*) filter (where ub.level = 'silver'),
         count(*) filter (where ub.level = 'gold')
  from badges b left join user_badges ub on ub.badge_code = b.code
  group by b.code, b.label
  order by b.code;
end $$;
revoke execute on function admin_badge_levels() from public, anon;
grant execute on function admin_badge_levels() to authenticated;

-- The candidates of the Témoin d'or: the accounts of the team only.
create function admin_trophy_witness_candidates() returns table (id uuid, pseudo text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the candidates' using errcode = '42501';
  end if;
  return query select p.id, p.pseudo from profiles p where p.is_admin order by lower(p.pseudo);
end $$;
revoke execute on function admin_trophy_witness_candidates() from public, anon;
grant execute on function admin_trophy_witness_candidates() to authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices', 'set_club_min_players',
                    'edit_discipline_sheet', 'exclude_from_ranking', 'dismiss_podium_flag', 'set_trophy_witness',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- Picks the account of the Témoin d'or among the team. Returns 'saved', 'unchanged', 'not_team'
-- (not an account of the team) or 'season_running' (an account is already set: changing it waits
-- for the next season unless p_correct, « Corriger une erreur »). The change is logged.
create function admin_pick_trophy_witness(p_user uuid, p_correct boolean default false)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_before uuid;
begin
  if not is_admin() then
    raise exception 'only an admin sets the trophy settings' using errcode = '42501';
  end if;
  if not exists (select 1 from profiles where id = p_user and is_admin) then
    return 'not_team';
  end if;
  select witness_id into v_before from trophy_settings;
  if v_before is not distinct from p_user then
    return 'unchanged';
  end if;
  if v_before is not null and not coalesce(p_correct, false) then
    return 'season_running';
  end if;
  update trophy_settings set witness_id = p_user where id;
  perform private.log_admin_action('set_trophy_witness', null,
    jsonb_build_object('before', v_before, 'after', p_user, 'correction', coalesce(p_correct, false)));
  return 'saved';
end $$;
revoke execute on function admin_pick_trophy_witness(uuid, boolean) from public, anon;
grant execute on function admin_pick_trophy_witness(uuid, boolean) to authenticated;
