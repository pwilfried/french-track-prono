-- #1264: in the Manager, an athlete earns at every competition they run, so the price reads how
-- often they run. Each competition gets a race level (only the levels the game covers count); the
-- admin pastes the athletes of past meetings (2024-25 and 2025-26: the app has no history), and the
-- current season counts the athletes entered in the competitions of the game. The admin can correct
-- a count by hand, kept apart. The « often / sometimes / rarely in France » setting (#1028) goes.
-- Rules in src/domain/race-history.ts.

-- Levels that count; 'other' (the default) does not.
create function private.is_race_level(p_level text) returns boolean
language sql immutable set search_path = public as $$
  select p_level in ('diamond_league', 'championship', 'france_elite', 'tour_gold', 'other')
$$;
revoke execute on function private.is_race_level(text) from public, anon, authenticated;

alter table competitions
  add column race_level text not null default 'other' check (race_level in ('diamond_league', 'championship', 'france_elite', 'tour_gold',
                                  'other'));
-- The display level some competitions already have tells their race level.
update competitions
set race_level = case
  when level = 'diamond-league' then 'diamond_league'
  when level = 'championnat' then 'championship'
  else 'tour_gold' end
where level in ('diamond-league', 'championnat') or level like '%tour-gold';

-- A meeting of the past, as the admin pasted it: no event, no prediction in the game. The file is
-- never kept: only who ran, in which event.
create table race_history_meetings (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  held_on     date not null check (held_on between date '2000-01-01' and date '2100-01-01'),
  race_level  text not null check (race_level in ('diamond_league', 'championship', 'france_elite', 'tour_gold',
                                  'other')),
  source_kind text not null check (source_kind in ('results', 'start_list')),
  updated_at  timestamptz not null default now()
);
create unique index race_history_meetings_name_day on race_history_meetings (lower(name), held_on);

create table race_history_entries (
  meeting_id uuid not null references race_history_meetings(id) on delete cascade,
  athlete_id uuid not null references athletes(id) on delete cascade,
  event      text not null check (char_length(event) <= 80),
  primary key (meeting_id, athlete_id, event)
);
create index race_history_entries_athlete on race_history_entries (athlete_id);

-- The admin's correction of a count, by season and level: what they typed minus what was counted.
create table athlete_race_adjustments (
  athlete_id uuid not null references athletes(id) on delete cascade,
  season     int not null check (season between 2000 and 2100),
  race_level text not null
    check (race_level in ('diamond_league', 'championship', 'france_elite', 'tour_gold')),
  delta      int not null check (delta between -30 and 30 and delta <> 0),
  primary key (athlete_id, season, race_level)
);

-- A PB or SB read in a timing PDF: proposed on the athlete page, written only if the admin says so.
create table athlete_record_proposals (
  athlete_id uuid not null references athletes(id) on delete cascade,
  discipline text not null references disciplines(name) on update cascade on delete cascade,
  kind       text not null check (kind in ('pr', 'sb')),
  mark       text not null check (char_length(mark) between 1 and 20),
  meeting_id uuid not null references race_history_meetings(id) on delete cascade,
  primary key (athlete_id, discipline, kind)
);

alter table race_history_meetings enable row level security;
alter table race_history_entries enable row level security;
alter table athlete_race_adjustments enable row level security;
alter table athlete_record_proposals enable row level security;
create policy admin_read on race_history_meetings for select to authenticated using (is_admin());
create policy admin_read on race_history_entries for select to authenticated using (is_admin());
create policy admin_read on athlete_race_adjustments for select to authenticated using (is_admin());
create policy admin_read on athlete_record_proposals for select to authenticated using (is_admin());
revoke all on race_history_meetings, race_history_entries, athlete_race_adjustments,
  athlete_record_proposals from anon, authenticated;
grant select on race_history_meetings, race_history_entries, athlete_race_adjustments,
  athlete_record_proposals to authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- The races of an athlete by season and level: the meetings of the past, the competitions of the
-- game of the current season (published, level other than 'other'), and the admin's correction.
-- A meeting counts once, whatever the number of events the athlete ran in it.
create function athlete_race_counts(p_athlete uuid)
returns table (season int, race_level text, history int, game int, adjustment int)
language sql stable security definer set search_path = public as $$
  with past as (
    select season_of(m.held_on) as yr, m.race_level as lvl, count(distinct m.id)::int as n
    from race_history_entries e
    join race_history_meetings m on m.id = e.meeting_id
    where e.athlete_id = p_athlete and m.race_level <> 'other'
    group by 1, 2
  ), played as (
    select season_of(c.ends_on) as yr, c.race_level as lvl, count(*)::int as n
    from competition_athletes ca
    join competitions c on c.id = ca.competition_id
    where ca.athlete_id = p_athlete and c.race_level <> 'other' and not c.is_draft
      and season_of(c.ends_on) = season_of((now() at time zone 'Europe/Paris')::date)
    group by 1, 2
  ), fixed as (
    select a.season as yr, a.race_level as lvl, a.delta as n
    from athlete_race_adjustments a where a.athlete_id = p_athlete
  ), keys as (
    select yr, lvl from past union select yr, lvl from played union select yr, lvl from fixed
  )
  select k.yr, k.lvl, coalesce(p.n, 0), coalesce(g.n, 0), coalesce(f.n, 0)
  from keys k
  left join past p on p.yr = k.yr and p.lvl = k.lvl
  left join played g on g.yr = k.yr and g.lvl = k.lvl
  left join fixed f on f.yr = k.yr and f.lvl = k.lvl
  order by k.yr desc, k.lvl
$$;
revoke execute on function athlete_race_counts(uuid) from public, anon;
grant execute on function athlete_race_counts(uuid) to authenticated;

-- Sets the race level of a competition of the game (admins of the app only).
create function admin_set_competition_race_level(p_competition uuid, p_level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin sets the race level' using errcode = '42501';
  end if;
  if p_level is null or not private.is_race_level(p_level) then
    raise exception 'unknown race level' using errcode = '22023';
  end if;
  update competitions set race_level = p_level where id = p_competition;
  if not found then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  perform private.log_admin_action('edit_competition', null,
    jsonb_build_object('competition', p_competition, 'race_level', p_level));
end $$;
revoke execute on function admin_set_competition_race_level(uuid, text) from public, anon;
grant execute on function admin_set_competition_race_level(uuid, text) to authenticated;

-- Saves a meeting of the past and replaces its list: p_entries is [{athlete, event}], p_records
-- [{athlete, discipline, kind, mark}] (PB and SB read in the file, proposed only). The meeting is
-- p_meeting, or the one of the same name and day; results replace a start list, never the other
-- way round (FT077). Unknown athletes and disciplines are skipped. Returns the meeting.
create function admin_save_race_meeting(p_meeting uuid, p_name text, p_held_on date,
                                        p_level text, p_kind text, p_entries jsonb,
                                        p_records jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
  v_kind text;
  v_count int;
begin
  if not is_admin() then
    raise exception 'only an admin imports a meeting' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 120 or p_held_on is null
     or p_held_on not between date '2000-01-01' and date '2100-01-01'
     or p_level is null or not private.is_race_level(p_level)
     or p_kind is null or p_kind not in ('results', 'start_list')
     or jsonb_typeof(p_entries) is distinct from 'array'
     or jsonb_array_length(p_entries) not between 1 and 3000
     or jsonb_typeof(coalesce(p_records, '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_records, '[]')) > 3000 then
    raise exception 'invalid meeting' using errcode = '22023';
  end if;

  if p_meeting is not null then
    select id, source_kind into v_id, v_kind from race_history_meetings where id = p_meeting;
    if v_id is null then
      raise exception 'unknown meeting' using errcode = 'P0002';
    end if;
  else
    select id, source_kind into v_id, v_kind from race_history_meetings
    where lower(name) = lower(v_name) and held_on = p_held_on;
  end if;
  if v_kind = 'results' and p_kind = 'start_list' then
    raise exception 'a start list does not replace results' using errcode = 'FT077';
  end if;

  if v_id is null then
    insert into race_history_meetings (name, held_on, race_level, source_kind)
    values (v_name, p_held_on, p_level, p_kind) returning id into v_id;
  else
    update race_history_meetings
    set name = v_name, held_on = p_held_on, race_level = p_level, source_kind = p_kind,
        updated_at = now()
    where id = v_id;
    delete from race_history_entries where meeting_id = v_id;
    delete from athlete_record_proposals where meeting_id = v_id;
  end if;

  insert into race_history_entries (meeting_id, athlete_id, event)
  select distinct v_id, a.id, left(btrim(coalesce(e ->> 'event', '')), 80)
  from jsonb_array_elements(p_entries) e
  join athletes a on a.id::text = e ->> 'athlete'
  on conflict do nothing;
  get diagnostics v_count = row_count;

  insert into athlete_record_proposals (athlete_id, discipline, kind, mark, meeting_id)
  select distinct on (a.id, d.name, r ->> 'kind') a.id, d.name, r ->> 'kind',
         left(btrim(r ->> 'mark'), 20), v_id
  from jsonb_array_elements(coalesce(p_records, '[]')) r
  join athletes a on a.id::text = r ->> 'athlete'
  join disciplines d on d.name = r ->> 'discipline'
  where r ->> 'kind' in ('pr', 'sb') and char_length(btrim(coalesce(r ->> 'mark', ''))) between 1 and 20
  on conflict (athlete_id, discipline, kind)
    do update set mark = excluded.mark, meeting_id = excluded.meeting_id;

  perform private.log_admin_action('set_race_history', null,
    jsonb_build_object('meeting', v_id, 'name', v_name, 'held_on', p_held_on,
                       'race_level', p_level, 'kind', p_kind, 'count', v_count));
  return v_id;
end $$;
revoke execute on function admin_save_race_meeting(uuid, text, date, text, text, jsonb, jsonb)
  from public, anon;
grant execute on function admin_save_race_meeting(uuid, text, date, text, text, jsonb, jsonb)
  to authenticated;

-- Deletes a meeting of the past, its list and its proposals.
create function admin_delete_race_meeting(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if not is_admin() then
    raise exception 'only an admin deletes a meeting' using errcode = '42501';
  end if;
  delete from race_history_meetings where id = p_meeting returning name into v_name;
  if v_name is null then
    raise exception 'unknown meeting' using errcode = 'P0002';
  end if;
  perform private.log_admin_action('set_race_history', null,
    jsonb_build_object('meeting', p_meeting, 'name', v_name, 'deleted', true));
end $$;
revoke execute on function admin_delete_race_meeting(uuid) from public, anon;
grant execute on function admin_delete_race_meeting(uuid) to authenticated;

-- The admin sets the number of races of an athlete in a season and level (0 to 30): the difference
-- with what is counted is kept apart, and none when they agree.
create function admin_set_athlete_race_count(p_athlete uuid, p_season int, p_level text,
                                             p_count int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_counted int;
  v_delta int;
begin
  if not is_admin() then
    raise exception 'only an admin corrects a count' using errcode = '42501';
  end if;
  if p_count is null or p_count not between 0 and 30 or p_season is null
     or p_season not between 2000 and 2100 or p_level is null
     or p_level not in ('diamond_league', 'championship', 'france_elite', 'tour_gold') then
    raise exception 'invalid count' using errcode = '22023';
  end if;
  if not exists (select 1 from athletes where id = p_athlete) then
    raise exception 'unknown athlete' using errcode = 'P0002';
  end if;
  select coalesce(sum(c.history + c.game), 0) into v_counted
  from athlete_race_counts(p_athlete) c where c.season = p_season and c.race_level = p_level;
  v_delta := p_count - v_counted;
  if v_delta not between -30 and 30 then
    raise exception 'invalid count' using errcode = '22023';
  end if;
  delete from athlete_race_adjustments
  where athlete_id = p_athlete and season = p_season and race_level = p_level;
  if v_delta <> 0 then
    insert into athlete_race_adjustments (athlete_id, season, race_level, delta)
    values (p_athlete, p_season, p_level, v_delta);
  end if;
  perform private.log_admin_action('set_race_history', null,
    jsonb_build_object('athlete', p_athlete, 'season', p_season, 'race_level', p_level,
                       'count', p_count, 'adjustment', v_delta));
end $$;
revoke execute on function admin_set_athlete_race_count(uuid, int, text, int) from public, anon;
grant execute on function admin_set_athlete_race_count(uuid, int, text, int) to authenticated;

-- Drops a proposed PB or SB, once taken or refused.
create function admin_dismiss_record_proposal(p_athlete uuid, p_discipline text, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin handles a proposal' using errcode = '42501';
  end if;
  delete from athlete_record_proposals
  where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind;
end $$;
revoke execute on function admin_dismiss_record_proposal(uuid, text, text) from public, anon;
grant execute on function admin_dismiss_record_proposal(uuid, text, text) to authenticated;

-- Merging two athletes (#1214) keeps the races of the duplicate: they move to the athlete kept
-- before the merge of 20261130100000 deletes the duplicate (its checks still run, and an error
-- there undoes the move). The athlete kept keeps their own correction and proposals.
alter function admin_merge_athlete(uuid, uuid) rename to merge_athlete;
alter function merge_athlete(uuid, uuid) set schema private;
revoke execute on function private.merge_athlete(uuid, uuid) from public, anon, authenticated;

create function admin_merge_athlete(p_from uuid, p_into uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can merge athletes' using errcode = '42501';
  end if;
  if p_from is distinct from p_into and exists (select 1 from athletes where id = p_into) then
    insert into race_history_entries (meeting_id, athlete_id, event)
    select meeting_id, p_into, event from race_history_entries where athlete_id = p_from
    on conflict do nothing;
    insert into athlete_race_adjustments (athlete_id, season, race_level, delta)
    select p_into, season, race_level, delta from athlete_race_adjustments
    where athlete_id = p_from
    on conflict do nothing;
    insert into athlete_record_proposals (athlete_id, discipline, kind, mark, meeting_id)
    select p_into, discipline, kind, mark, meeting_id from athlete_record_proposals
    where athlete_id = p_from
    on conflict do nothing;
  end if;
  return private.merge_athlete(p_from, p_into);
end $$;
revoke execute on function admin_merge_athlete(uuid, uuid) from public, anon;
grant execute on function admin_merge_athlete(uuid, uuid) to authenticated;

-- « Often / sometimes / rarely in France » goes: the race counts replace it.
drop function admin_set_athlete_manager_profile(uuid, text, text);
alter table athletes drop column france_presence;

create function admin_set_athlete_manager_profile(p_athlete uuid, p_condition text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_condition is null or p_condition not in ('fit', 'doubtful', 'out') then
    raise exception 'unknown condition' using errcode = '22023';
  end if;
  update athletes set manager_condition = p_condition where id = p_athlete;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'manager_condition', p_condition));
end $$;
revoke execute on function admin_set_athlete_manager_profile(uuid, text) from public, anon;
grant execute on function admin_set_athlete_manager_profile(uuid, text) to authenticated;

update manager_rules set rules = rules #- '{pricing,rarelyFactor}'
where rules -> 'pricing' ? 'rarelyFactor';
update manager_leagues set rules = rules #- '{pricing,rarelyFactor}'
where rules -> 'pricing' ? 'rarelyFactor';
