-- #1321: the minimum of players for a club to be ranked (3 until now, fixed in the code) is a
-- setting of the whole game, read by everyone, set by an admin of the app with a line in the
-- admin log. Same shape as season_settings (#1225).

-- One row. Every update says "where id": pg_safeupdate refuses an update without a where clause.
create table club_ranking_settings (
  id          boolean primary key default true check (id),
  min_players smallint not null default 3 check (min_players between 2 and 10)
);
insert into club_ranking_settings default values;
alter table club_ranking_settings enable row level security;
create policy read_all on club_ranking_settings for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on club_ranking_settings from anon, authenticated;
grant select on club_ranking_settings to anon, authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices', 'set_club_min_players',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- Sets the minimum (admins of the app only), from 2 to 10: otherwise 22023, nothing changes.
-- The admin log keeps the value before and after.
create function admin_set_club_min_players(p_min int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before int;
begin
  if not is_admin() then
    raise exception 'only an admin sets the club ranking' using errcode = '42501';
  end if;
  if p_min is null or p_min not between 2 and 10 then
    raise exception 'the minimum is from 2 to 10 players' using errcode = '22023';
  end if;
  select min_players into v_before from club_ranking_settings where id;
  update club_ranking_settings set min_players = p_min where id;
  perform private.log_admin_action('set_club_min_players', null,
    jsonb_build_object('from', jsonb_build_object('minPlayers', v_before),
                       'to', jsonb_build_object('minPlayers', p_min)));
end $$;
revoke execute on function admin_set_club_min_players(int) from public, anon;
grant execute on function admin_set_club_min_players(int) to authenticated;
