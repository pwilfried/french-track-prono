-- Immutable admin log (v0.40, #1299): no line can be changed or erased, not even by an admin or a
-- security definer function; a line can carry the values before and after and a reason; security
-- events have their own kinds; a reversible action can be undone, once, and the undo is a line of
-- its own. Error codes: 42501 not an admin, P0002 unknown line, 22023 invalid security event,
-- FT067 the log is append only, FT068 not reversible, FT069 already undone, FT070 changed since.

alter table admin_actions
  add column before     jsonb check (before is null or jsonb_typeof(before) = 'object'),
  add column after      jsonb check (after is null or jsonb_typeof(after) = 'object'),
  add column reason     text check (char_length(reason) between 1 and 500),
  add column reversible boolean not null default false,
  -- Set on the line written by an undo: the line it undoes. A line is undone at most once.
  add column undoes     uuid references admin_actions(id);
create unique index admin_actions_undone_once on admin_actions (undoes) where undoes is not null;

-- A deleted event leaves its lines, without the link (they were erased with it until now).
alter table admin_actions drop constraint admin_actions_event_id_fkey;
alter table admin_actions add constraint admin_actions_event_id_fkey
  foreign key (event_id) references events(id) on delete set null;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- Append only. The only change let through: a deleted account or event empties its link (the
-- foreign keys do it), so a player can still leave and their pseudo with them.
create function private.admin_actions_append_only() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'admin_id' - 'event_id') = (to_jsonb(old) - 'admin_id' - 'event_id')
       and (new.admin_id is null or new.admin_id = old.admin_id)
       and (new.event_id is null or new.event_id = old.event_id) then
      return new;
    end if;
  end if;
  raise exception 'the admin log is append only' using errcode = 'FT067';
end $$;
revoke execute on function private.admin_actions_append_only() from public, anon, authenticated;

create trigger append_only before update or delete on admin_actions
  for each row execute function private.admin_actions_append_only();
create trigger append_only_truncate before truncate on admin_actions
  for each statement execute function private.admin_actions_append_only();

-- The writer of a change: values before and after, reversible or not, an optional reason. Inside
-- admin_undo_action, the line also says which line it undoes (setting `ftp.undoes`).
create function private.log_admin_change(p_action text, p_event uuid, p_payload jsonb,
  p_before jsonb, p_after jsonb, p_reversible boolean, p_reason text default null)
returns void language sql security definer set search_path = public as $$
  insert into admin_actions (admin_id, action, event_id, payload, before, after, reversible,
                             reason, undoes)
  values (auth.uid(), p_action, p_event, coalesce(p_payload, '{}'), p_before, p_after,
          coalesce(p_reversible, false), nullif(btrim(coalesce(p_reason, '')), ''),
          nullif(current_setting('ftp.undoes', true), '')::uuid)
$$;
revoke execute on function private.log_admin_change(text, uuid, jsonb, jsonb, jsonb, boolean, text)
  from public, anon;
grant execute on function private.log_admin_change(text, uuid, jsonb, jsonb, jsonb, boolean, text)
  to authenticated;

-- The scale (as in 20261108240000_odds_scoring.sql), with the value before and after; reversible.
create or replace function admin_set_scoring_rule(p_key text, p_value numeric) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before numeric;
begin
  if not is_admin() then
    raise exception 'only an admin can change the scale' using errcode = '42501';
  end if;
  if p_value is null or p_value <= 0 or (p_key = 'flair_threshold' and p_value > 1) then
    raise exception 'invalid value' using errcode = '22023';
  end if;
  select value into v_before from scoring_rules where key = p_key for update;
  if not found then
    raise exception 'unknown rule' using errcode = 'FT007';
  end if;
  update scoring_rules set value = p_value where key = p_key;
  perform private.log_admin_change('set_rule', null,
    jsonb_build_object('rule', p_key, 'value', p_value),
    jsonb_build_object(p_key, v_before), jsonb_build_object(p_key, p_value), true);
end $$;

-- The Manager rules (as in 20261111100000_manager_rules.sql), with the rules and competitions
-- before and after. Not reversible yet: a competition may have gone since.
create or replace function admin_set_manager_rules(p_rules jsonb, p_competition_slugs text[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_wanted int := coalesce((select count(distinct s) from unnest(p_competition_slugs) s), 0);
  v_before jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin sets the Manager rules' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'object'
     or jsonb_typeof(p_rules -> 'budget') is distinct from 'number'
     or (p_rules ->> 'budget')::numeric <= 0 then
    raise exception 'invalid Manager rules' using errcode = '22023';
  end if;
  if (select count(*) from competitions where slug = any(p_competition_slugs)) <> v_wanted then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  select jsonb_build_object('rules', r.rules, 'competitions',
           coalesce((select jsonb_agg(c.slug order by c.slug) from manager_competitions mc
                     join competitions c on c.id = mc.competition_id), '[]'))
    into v_before
  from manager_rules r where r.id;
  update manager_rules set rules = p_rules, updated_at = now() where id;
  delete from manager_competitions where true;
  insert into manager_competitions (competition_id)
  select id from competitions where slug = any(p_competition_slugs);
  perform private.log_admin_change('set_manager_rules', null,
    jsonb_build_object('rules', p_rules, 'competitions', to_jsonb(p_competition_slugs)),
    v_before,
    jsonb_build_object('rules', p_rules, 'competitions',
      coalesce((select jsonb_agg(distinct s order by s) from unnest(p_competition_slugs) s), '[]')),
    false);
end $$;

-- The jokers (as in 20261122130000_league_jokers.sql), now logged with the state before and after;
-- reversible.
create or replace function set_joker_active(p_game text, p_kind text, p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before boolean;
begin
  if not is_admin() then
    raise exception 'only an admin sets the jokers' using errcode = '42501';
  end if;
  select active into v_before from jokers where game = p_game and kind = p_kind for update;
  if not found then
    raise exception 'unknown joker' using errcode = 'P0002';
  end if;
  update jokers set active = p_active where game = p_game and kind = p_kind;
  perform private.log_admin_change('set_joker', null,
    jsonb_build_object('game', p_game, 'kind', p_kind),
    jsonb_build_object(p_kind, v_before), jsonb_build_object(p_kind, p_active), true);
end $$;

-- A security event the app sees and the database does not: an admin signs in to the back-office,
-- looks a player up by e-mail, exports a player's data. Adding or removing an admin is logged by
-- the database itself, in the function that does it.
create function admin_log_security_event(p_action text, p_detail jsonb default '{}')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin writes a security event' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('admin_sign_in', 'search_email', 'export_personal_data')
     or jsonb_typeof(coalesce(p_detail, '{}')) <> 'object'
     or octet_length(coalesce(p_detail, '{}')::text) > 1000 then
    raise exception 'invalid security event' using errcode = '22023';
  end if;
  perform private.log_admin_change(p_action, null, coalesce(p_detail, '{}'), null, null, false);
end $$;
revoke execute on function admin_log_security_event(text, jsonb) from public, anon;
grant execute on function admin_log_security_event(text, jsonb) to authenticated;

-- Undoes a reversible line: puts back the value before, if nobody changed it since. The function
-- that puts it back writes the new line as usual, marked as undoing this one.
create function admin_undo_action(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v admin_actions;
  v_key text;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select * into v from admin_actions where id = p_id;
  if not found then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  if not v.reversible or v.before is null or v.after is null then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  if exists (select 1 from admin_actions where undoes = p_id) then
    raise exception 'already undone' using errcode = 'FT069';
  end if;
  select k into v_key from jsonb_object_keys(v.before) k limit 1;
  perform set_config('ftp.undoes', p_id::text, true);
  case v.action
    when 'set_rule' then
      if (select value from scoring_rules where key = v_key)
         is distinct from (v.after ->> v_key)::numeric then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform admin_set_scoring_rule(v_key, (v.before ->> v_key)::numeric);
    when 'set_joker' then
      if (select active from jokers where game = v.payload ->> 'game' and kind = v_key)
         is distinct from (v.after ->> v_key)::boolean then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform set_joker_active(v.payload ->> 'game', v_key, (v.before ->> v_key)::boolean);
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  -- Two undos at once: the second one finds the first.
  raise exception 'already undone' using errcode = 'FT069';
end $$;
revoke execute on function admin_undo_action(uuid) from public, anon;
grant execute on function admin_undo_action(uuid) to authenticated;
