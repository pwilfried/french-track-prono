-- #2379: the plausible marks of a discipline live here, and only here. They were written twice, in
-- src/domain/mark-range.ts and in discipline_mark_range(); the app now reads disciplines.mark_min
-- and mark_max. A discipline starts with the bounds of its family (mark_range()), then the admin
-- sets its own. They change no point: a new bound counts at once, and only for a new mark.
-- Error codes: 42501 not an admin, FT003 unknown discipline, 22023 value out of its bounds,
-- FT070 changed since, FT128 a discipline in use is not deleted.

alter table disciplines
  -- Bounds included, in the unit of the discipline.
  add column mark_min numeric,
  add column mark_max numeric;
-- The values so far.
update disciplines d set mark_min = r.lo, mark_max = r.hi
from (select o.name, m.lo, m.hi
      from disciplines o cross join lateral discipline_mark_range(o.name, o.family, o.unit) m) r
where r.name = d.name;
alter table disciplines
  alter column mark_min set not null,
  alter column mark_max set not null,
  -- Whole hundredths, under the largest mark a prediction stores (predictions_marks_bounded). The
  -- app checks the same (isValidRange, src/domain/mark-range.ts).
  add constraint disciplines_marks_check check (
    mark_min > 0 and mark_min < mark_max and mark_max < 100000
    and mod(mark_min, 0.01) = 0 and mod(mark_max, 0.01) = 0);

create function private.first_mark_range() returns trigger
language plpgsql set search_path = public as $$
begin
  select coalesce(new.mark_min, r.lo), coalesce(new.mark_max, r.hi)
    into new.mark_min, new.mark_max
  from mark_range(new.family, new.unit) r;
  return new;
end $$;
revoke execute on function private.first_mark_range() from public, anon, authenticated;
create trigger first_mark_range before insert on disciplines
  for each row execute function private.first_mark_range();

-- Read by the predictions and the joker « Chrono » (mark_in_range) and by the thresholds of the
-- Manager (manager_sheet_problem).
create or replace function discipline_mark_range(
  p_discipline text, p_family text, p_unit text, out lo numeric, out hi numeric
)
language sql stable set search_path = public as $$
  select coalesce(d.mark_min, r.lo), coalesce(d.mark_max, r.hi)
  from mark_range(p_family, p_unit) r
  left join disciplines d on d.name = p_discipline
$$;

-- What a line of the history keeps of a discipline; its bounds only when the change sets them.
create function private.discipline_values(d disciplines, p_bounds boolean) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object('tolerance', d.tolerance, 'chrono_margin', d.chrono_margin)
         || case when p_bounds then jsonb_build_object('mark_min', d.mark_min, 'mark_max', d.mark_max)
                 else '{}' end
$$;
revoke execute on function private.discipline_values(disciplines, boolean)
  from public, anon, authenticated;

-- As in 20261225151320_discipline_rules.sql, with the bounds of the discipline itself, never of its
-- family. Without them (the app deployed before this version), they stay.
drop function admin_set_discipline_rules(text, numeric, numeric, boolean);
create function admin_set_discipline_rules(p_discipline text, p_tolerance numeric,
                                           p_chrono_margin numeric, p_family boolean default false,
                                           p_mark_min numeric default null,
                                           p_mark_max numeric default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_names text[];
  v_before jsonb;
  v_after jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin sets the rules of a discipline' using errcode = '42501';
  end if;
  if (p_mark_min is null) <> (p_mark_max is null) then
    raise exception 'both bounds or none' using errcode = '22023';
  end if;
  -- In the order of the names: two saves at once wait for each other, never in a deadlock.
  select array_agg(x.name),
         jsonb_object_agg(x.name, private.discipline_values(x.d, p_mark_min is not null
                                                               and x.name = p_discipline))
    into v_names, v_before
  from (select d, d.name from disciplines d
        where d.name = p_discipline
           or (p_family and d.family = (select o.family from disciplines o where o.name = p_discipline))
        order by d.name for update) x;
  if v_names is null then
    raise exception 'unknown discipline' using errcode = 'FT003';
  end if;
  update disciplines set tolerance = p_tolerance, chrono_margin = p_chrono_margin
  where name = any (v_names);
  update disciplines set mark_min = p_mark_min, mark_max = p_mark_max
  where name = p_discipline and p_mark_min is not null;
  select jsonb_object_agg(d.name, private.discipline_values(d, p_mark_min is not null
                                                               and d.name = p_discipline))
    into v_after from disciplines d where d.name = any (v_names);
  insert into admin_actions (admin_id, action, payload, before, after, reversible)
  values (auth.uid(), 'set_tolerance',
          jsonb_build_object('discipline', p_discipline, 'family', p_family),
          v_before, v_after, true)
  returning id into v_id;
  return v_id;
exception when check_violation or not_null_violation then
  raise exception 'value out of its bounds' using errcode = '22023';
end $$;
revoke execute on function
  admin_set_discipline_rules(text, numeric, numeric, boolean, numeric, numeric) from public, anon;
grant execute on function
  admin_set_discipline_rules(text, numeric, numeric, boolean, numeric, numeric) to authenticated;

-- As in 20261225151320_discipline_rules.sql, with the bounds when the line has them.
create or replace function private.undo_discipline_rules(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_rule record;
begin
  for v_rule in select r.key as name, r.value as rules from jsonb_each(v.before) r order by r.key
  loop
    if (select private.discipline_values(d, v_rule.rules ? 'mark_min')
        from disciplines d where d.name = v_rule.name for update)
       is distinct from v.after -> v_rule.name then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
    update disciplines
    set tolerance = (v_rule.rules ->> 'tolerance')::numeric,
        chrono_margin = (v_rule.rules ->> 'chrono_margin')::numeric,
        mark_min = coalesce((v_rule.rules ->> 'mark_min')::numeric, mark_min),
        mark_max = coalesce((v_rule.rules ->> 'mark_max')::numeric, mark_max)
    where name = v_rule.name;
  end loop;
  perform private.log_admin_change('set_tolerance', null, v.payload, v.after, v.before, true);
end $$;

-- True when something else than its own sheet and records names the discipline.
create function private.discipline_used(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where discipline = p_name or p_name = any (sub_disciplines))
      or exists (select 1 from athlete_disciplines where discipline = p_name)
      or exists (select 1 from athlete_records where discipline = p_name)
      or exists (select 1 from athlete_record_proposals where discipline = p_name)
      or exists (select 1 from manager_lineup_entries where discipline = p_name)
      or exists (select 1 from manager_joker_plays where discipline = p_name)
      or exists (select 1 from player_details where p_name = any (disciplines))
      or exists (select 1 from fun_facts where discipline = p_name)
$$;
revoke execute on function private.discipline_used(text) from public, anon, authenticated;

-- Per discipline: how many events use it, whether anything does, and its marks on file with their
-- extremes, from which the app suggests bounds. A mark is read once: the results sheet of an event,
-- else its podium, then the records that do not come from these results. One under half the median
-- or over twice it is a typo, not read. month_below and month_above: the results of this month out
-- of the bounds, typos included.
create function admin_discipline_marks()
returns table (discipline text, events int, used boolean, marks int, lowest numeric,
               highest numeric, month_below int, month_above int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then
    raise exception 'only an admin reads the marks of the disciplines' using errcode = '42501';
  end if;
  return query
  with sheets as (
    select p.event_id, p.athlete_id, p.mark from event_performances p where p.mark is not null
    union all
    select r.event_id, r.athlete_id, r.mark from results r
    where r.mark is not null
      and not exists (select 1 from event_performances p
                      where p.event_id = r.event_id and p.athlete_id = r.athlete_id
                        and p.mark is not null)
  ),
  results_read as materialized (
    select e.discipline, parse_mark(s.mark) as value,
           date_trunc('month', e.starts_at at time zone 'Europe/Paris')
             = date_trunc('month', now() at time zone 'Europe/Paris') as this_month
    from sheets s
    join events e on e.id = s.event_id
    join competitions c on c.id = e.competition_id and not c.is_draft
  ),
  on_file as materialized (
    select o.discipline, o.value
    from (select r.discipline, r.value from results_read r
          union all
          select a.discipline, a.mark_value from athlete_records a
          where a.source is distinct from 'results'
          union all
          select w.discipline, w.mark from discipline_records w) o
    where o.value > 0
  ),
  medians as (
    select o.discipline, percentile_disc(0.5) within group (order by o.value) as median
    from on_file o group by o.discipline
  ),
  extremes as (
    select o.discipline, count(*)::int as marks, min(o.value) as lowest, max(o.value) as highest
    from on_file o join medians m on m.discipline = o.discipline
    where o.value between m.median / 2 and m.median * 2
    group by o.discipline
  ),
  month as (
    select r.discipline, (count(*) filter (where r.value < d.mark_min))::int as below,
           (count(*) filter (where r.value > d.mark_max))::int as above
    from results_read r join disciplines d on d.name = r.discipline
    where r.this_month
    group by r.discipline
  )
  select d.name, (select count(*)::int from events e where e.discipline = d.name),
         private.discipline_used(d.name), coalesce(x.marks, 0), x.lowest, x.highest,
         coalesce(m.below, 0), coalesce(m.above, 0)
  from disciplines d
  left join extremes x on x.discipline = d.name
  left join month m on m.discipline = d.name;
end $$;
revoke execute on function admin_discipline_marks() from public, anon;
grant execute on function admin_discipline_marks() to authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance',
                    'edit_athlete', 'edit_competition', 'set_odds', 'set_rule',
                    'moderate_league', 'moderate_player', 'create_discipline', 'moderate_club',
                    'set_manager_rules', 'set_performances', 'run_manager_scoring', 'lock_event',
                    'reopen_event', 'set_season_cutover', 'review_suggestion', 'set_joker',
                    'publish_competition', 'set_race_history', 'apply_manager_prices',
                    'set_club_min_players', 'edit_discipline_sheet', 'exclude_from_ranking',
                    'dismiss_podium_flag', 'set_trophy_witness', 'set_pentathlon_answer',
                    'rank_pentathlon', 'set_national_selection', 'cut_joker', 'cancel_joker_cut',
                    'restore_joker', 'admin_sign_in', 'add_admin', 'remove_admin',
                    'search_email', 'export_personal_data', 'delete_discipline'));

-- Deletes a discipline nothing uses, with its sheet and its records.
create function admin_delete_discipline(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row disciplines;
begin
  if not is_admin() then
    raise exception 'only an admin deletes a discipline' using errcode = '42501';
  end if;
  -- Locked first: an event added meanwhile waits, then finds no discipline.
  select * into v_row from disciplines where name = p_name for update;
  if not found then
    raise exception 'unknown discipline' using errcode = 'FT003';
  end if;
  if private.discipline_used(p_name) then
    raise exception 'the discipline is in use' using errcode = 'FT128';
  end if;
  delete from disciplines where name = p_name;
  perform private.log_admin_change('delete_discipline', null,
    jsonb_build_object('discipline', p_name, 'deleted', to_jsonb(v_row)),
    jsonb_build_object('discipline', p_name), jsonb_build_object('discipline', null), false);
end $$;
revoke execute on function admin_delete_discipline(text) from public, anon;
grant execute on function admin_delete_discipline(text) to authenticated;

-- As before, with the bounds of each discipline, which the thresholds are checked against.
create or replace function my_manager_sheet(p_league uuid, p_competition uuid)
returns table (athlete_id uuid, disciplines jsonb, role text, slot int, discipline text,
               substitute_id uuid, threshold numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_manager_member(p_league) then
    raise exception 'only a participant reads their match sheet' using errcode = '42501';
  end if;
  if not exists (select 1 from manager_leagues
                 where id = p_league and p_competition = any(competition_ids)) then
    raise exception 'not an eligible competition of the league' using errcode = 'P0002';
  end if;
  return query
  select w.athlete_id,
         coalesce((select jsonb_agg(jsonb_build_object('name', o.discipline, 'family', o.family,
                                                       'unit', o.unit, 'mark_min', d.mark_min,
                                                       'mark_max', d.mark_max) order by o.rank)
                   from private.manager_discipline_options(p_competition, w.athlete_id) o
                   join disciplines d on d.name = o.discipline),
                  '[]'::jsonb),
         e.role, e.slot, e.discipline, e.substitute_id, e.threshold
  from manager_awards w
  left join manager_lineup_entries e
    on e.league_id = p_league and e.competition_id = p_competition
   and e.user_id = auth.uid() and e.athlete_id = w.athlete_id
  where w.league_id = p_league and w.user_id = auth.uid()
  order by w.athlete_id;
end $$;
