-- #1310: the scale is saved once, after a review. admin_set_scale() writes every changed value, the
-- line of the history and the announcement, or nothing, and returns the line, for « Annuler ».
-- The undo of a scale line puts back every value it changed and takes its announcement away.
-- admin_set_scoring_rule() (one value) stays for the app deployed before this version.
-- Error codes: 42501 not an admin, 22023 invalid value or announcement, FT007 unknown rule,
-- FT070 changed since. The bounds of each rule live in the app (src/domain/scale.ts).

create function admin_set_scale(p_rules jsonb, p_title text default null,
                                p_subtitle text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_before jsonb := '{}';
  v_announcement uuid;
  v_rule record;
begin
  if not is_admin() then
    raise exception 'only an admin can change the scale' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'object' or p_rules = '{}'
     or exists (select 1 from jsonb_each(p_rules) r where jsonb_typeof(r.value) <> 'number') then
    raise exception 'invalid scale' using errcode = '22023';
  end if;
  -- In the order of the keys: two saves at once wait for each other, never in a deadlock.
  for v_rule in select r.key, r.value::numeric as value from jsonb_each_text(p_rules) r order by r.key
  loop
    v_before := v_before
      || jsonb_build_object(v_rule.key, private.write_scoring_rule(v_rule.key, v_rule.value));
  end loop;
  -- No title: the players are not told.
  if p_title is not null then
    v_announcement := admin_publish_announcement('scale', p_title, p_subtitle, '/regles', true);
  end if;
  insert into admin_actions (admin_id, action, payload, before, after, reversible)
  values (auth.uid(), 'set_rule',
          jsonb_strip_nulls(jsonb_build_object('rules', p_rules, 'announcement', v_announcement)),
          v_before, p_rules, true)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function admin_set_scale(jsonb, text, text) from public, anon;
grant execute on function admin_set_scale(jsonb, text, text) to authenticated;

-- The undo of a scale line, called by admin_undo_action: every value goes back, or none. A value
-- changed since stops it: FT070. The announcement goes too: what it says is no longer true.
create function private.undo_scale_change(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_rule record;
begin
  for v_rule in select r.key, r.value::numeric as value from jsonb_each_text(v.before) r order by r.key
  loop
    if (select value from scoring_rules where key = v_rule.key for update)
       is distinct from (v.after ->> v_rule.key)::numeric then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
    perform private.write_scoring_rule(v_rule.key, v_rule.value);
  end loop;
  delete from announcements where id = (v.payload ->> 'announcement')::uuid;
  perform private.log_admin_change('set_rule', null, jsonb_build_object('rules', v.before),
    v.after, v.before, true);
end $$;
revoke execute on function private.undo_scale_change(admin_actions) from public, anon, authenticated;

-- As in 20261224180000_admin_import_program.sql, with the scale lines of several values.
create or replace function admin_undo_action(p_id uuid) returns void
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
      perform private.undo_scale_change(v);
    when 'set_joker' then
      if (select active from jokers where game = v.payload ->> 'game' and kind = v_key)
         is distinct from (v.after ->> v_key)::boolean then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform set_joker_active(v.payload ->> 'game', v_key, (v.before ->> v_key)::boolean);
    when 'moderate_club' then
      perform private.undo_club_line(v);
    when 'edit_athlete' then
      perform private.undo_meeting_import(v);
    when 'exclude_from_ranking' then
      perform private.undo_ranking_exclusion(v);
    when 'dismiss_podium_flag' then
      perform private.undo_podium_flag_dismissal(v);
    when 'edit_competition' then
      perform private.undo_program_import(v);
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  raise exception 'already undone' using errcode = 'FT069';
end $$;
