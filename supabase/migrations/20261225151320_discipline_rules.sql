-- #1320: the admin sets, per discipline, the tolerance of a predicted mark and the margin of the
-- joker « Chrono » (one per family so far, in the code). Both change the points, so a competition
-- keeps the ones in force at its first lock, like the scale: they are values of
-- competition_scale() (#1309), under the keys « tolerance:<discipline> » and
-- « chrono_margin:<discipline> ». disciplines holds the current ones.
-- set_discipline_tolerance() (the tolerance alone) stays for the app deployed before this version.
-- Error codes: 42501 not an admin, FT003 unknown discipline, 22023 value out of its bounds,
-- FT070 changed since.

alter table disciplines add column chrono_margin numeric;
-- The margins played so far: private.chrono_margin() gives now the first one of a new discipline.
update disciplines set chrono_margin = private.chrono_margin(family);
alter table disciplines
  -- Seconds, metres or points.
  alter column chrono_margin set not null,
  -- Whole hundredths, as marks are compared; the largest gaps are MAX_GAP in the app
  -- (src/domain/discipline-rules.ts). Not valid: a tolerance saved before the bounds stays.
  add constraint disciplines_gaps_check check (
    least(tolerance, chrono_margin) >= 0.01
    and greatest(tolerance, chrono_margin)
        <= case unit when 'time' then 300 when 'distance' then 5 else 500 end
    and mod(tolerance, 0.01) = 0 and mod(chrono_margin, 0.01) = 0) not valid;

create function private.first_chrono_margin() returns trigger
language plpgsql set search_path = public as $$
begin
  new.chrono_margin := coalesce(new.chrono_margin, private.chrono_margin(new.family));
  return new;
end $$;
revoke execute on function private.first_chrono_margin() from public, anon, authenticated;
create trigger first_chrono_margin before insert on disciplines
  for each row execute function private.first_chrono_margin();

-- The competitions so far keep the values of today, the ones their points were computed with.
insert into scale_versions (key, value, saved_at)
select r.key || ':' || d.name, r.value, '-infinity'
from disciplines d
cross join lateral (values ('tolerance', d.tolerance), ('chrono_margin', d.chrono_margin)) r(key, value)
order by d.name;

create function private.keep_discipline_versions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    -- Only a discipline without an event can go: no competition was scored with it.
    delete from scale_versions
    where key in ('tolerance:' || old.name, 'chrono_margin:' || old.name);
    return null;
  end if;
  if tg_op = 'INSERT' or new.tolerance is distinct from old.tolerance then
    insert into scale_versions (key, value) values ('tolerance:' || new.name, new.tolerance);
  end if;
  if tg_op = 'INSERT' or new.chrono_margin is distinct from old.chrono_margin then
    insert into scale_versions (key, value) values ('chrono_margin:' || new.name, new.chrono_margin);
  end if;
  return null;
end $$;
revoke execute on function private.keep_discipline_versions() from public, anon, authenticated;
create trigger keep_discipline_versions
  after insert or delete or update of tolerance, chrono_margin on disciplines
  for each row execute function private.keep_discipline_versions();

-- Sets the rules of a discipline, or of its whole family, in one line of the history. Returns the
-- line, for « Annuler ».
create function admin_set_discipline_rules(p_discipline text, p_tolerance numeric,
                                           p_chrono_margin numeric, p_family boolean default false)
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
  -- In the order of the names: two saves at once wait for each other, never in a deadlock.
  select array_agg(x.name),
         jsonb_object_agg(x.name, jsonb_build_object('tolerance', x.tolerance,
                                                     'chrono_margin', x.chrono_margin))
    into v_names, v_before
  from (select d.name, d.tolerance, d.chrono_margin from disciplines d
        where d.name = p_discipline
           or (p_family and d.family = (select o.family from disciplines o where o.name = p_discipline))
        order by d.name for update) x;
  if v_names is null then
    raise exception 'unknown discipline' using errcode = 'FT003';
  end if;
  update disciplines set tolerance = p_tolerance, chrono_margin = p_chrono_margin
  where name = any (v_names);
  select jsonb_object_agg(n, jsonb_build_object('tolerance', p_tolerance,
                                                'chrono_margin', p_chrono_margin))
    into v_after from unnest(v_names) n;
  insert into admin_actions (admin_id, action, payload, before, after, reversible)
  values (auth.uid(), 'set_tolerance',
          jsonb_build_object('discipline', p_discipline, 'family', p_family),
          v_before, v_after, true)
  returning id into v_id;
  return v_id;
exception when check_violation or not_null_violation then
  raise exception 'value out of its bounds' using errcode = '22023';
end $$;
revoke execute on function admin_set_discipline_rules(text, numeric, numeric, boolean)
  from public, anon;
grant execute on function admin_set_discipline_rules(text, numeric, numeric, boolean)
  to authenticated;

-- The undo of such a line, called by admin_undo_action: every value goes back, or none. A value
-- changed since, or a discipline gone, stops it: FT070.
create function private.undo_discipline_rules(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_rule record;
begin
  for v_rule in select r.key as name, r.value as rules from jsonb_each(v.before) r order by r.key
  loop
    if (select jsonb_build_object('tolerance', d.tolerance, 'chrono_margin', d.chrono_margin)
        from disciplines d where d.name = v_rule.name for update)
       is distinct from v.after -> v_rule.name then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
    update disciplines
    set tolerance = (v_rule.rules ->> 'tolerance')::numeric,
        chrono_margin = (v_rule.rules ->> 'chrono_margin')::numeric
    where name = v_rule.name;
  end loop;
  perform private.log_admin_change('set_tolerance', null, v.payload, v.after, v.before, true);
end $$;
revoke execute on function private.undo_discipline_rules(admin_actions)
  from public, anon, authenticated;

-- As in 20261225141310_scale_single_save.sql, with the lines of the disciplines.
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
    when 'set_tolerance' then
      perform private.undo_discipline_rules(v);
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

-- As in 20261225151312_joker_stats.sql, with the margin of the discipline in the competition.
create or replace function admin_joker_stats()
returns table (game text, kind text, leagues int, told int, others int, played int,
               played_leagues int, measured int, points numeric, winners int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_season int := season_of((now() at time zone 'Europe/Paris')::date);
begin
  if not is_admin() then
    raise exception 'only an admin reads the figures of the jokers' using errcode = '42501';
  end if;
  return query
  with open_leagues as materialized (
    select 'predictions' as game, l.id,
           not l.is_public and not private.league_jokers_frozen(l.id) as waiting
    from leagues l where l.closed_at is null
    union all
    select 'manager', l.id, not l.is_public and l.mercato_opened_at is null
    from manager_leagues l
    where not exists (select 1 from manager_honours h where h.league_id = l.id)
  ),
  held as materialized (
    select o.game, o.id as league_id, o.waiting, lj.kind
    from open_leagues o join league_jokers lj on lj.league_id = o.id
    where o.game = 'predictions'
    union all
    select o.game, o.id, o.waiting, mj.kind
    from open_leagues o join manager_league_jokers mj on mj.league_id = o.id
    where o.game = 'manager'
  ),
  season_competitions as materialized (
    select c.id, private.manager_locked(c.id) as locked,
           (select jsonb_object_agg(s.key, s.value) from competition_scale(c.slug) s) as scale
    from competitions c where season_of(c.ends_on) = v_season
  ),
  cards as materialized (
    select 'predictions' as game, p.kind, p.league_id,
           case
             when s.id is null or p.kind = 'spy' then null
             when p.kind = 'sabotage'
               then coalesce((m.data ->> 'points')::numeric - (m.data ->> 'before')::numeric, 0)
             when p.kind = 'mirror' then coalesce((m.data ->> 'points')::numeric - s.points, 0)
             when p.kind = 'chrono'
               -- To the hundredth, as withinTolerance() in src/domain/discipline.ts.
               then case when round(abs(p.mark - (s.detail ->> 'winnerMark')::numeric) * 100)
                              <= round((c.scale ->> ('chrono_margin:' || e.discipline))::numeric * 100)
                         then (c.scale ->> 'joker_chrono')::numeric else 0 end
             -- A line computed before the joker existed counts its general points.
             else coalesce((s.detail -> 'jokers' ->> p.kind)::numeric - s.points, 0)
           end as change
    from league_joker_plays p
    join events e on e.id = p.event_id and e.lock_at <= now()
    join season_competitions c on c.id = e.competition_id
    left join score_events s on s.event_id = p.event_id and s.user_id = p.user_id
                            and s.source = 'prediction'
    left join league_moments m on p.kind in ('sabotage', 'mirror') and m.league_id = p.league_id
                              and m.key = p.kind || ':' || p.event_id || ':' || p.user_id
    where not private.joker_given_back(p.league_id, p.user_id, p.event_id, p.kind)
    union all
    select 'manager', p.kind, p.league_id,
           (select (x ->> 'points')::numeric
            from manager_scores s, jsonb_array_elements(s.joker_effects) x
            where s.league_id = p.league_id and s.competition_id = p.competition_id
              and s.user_id = p.user_id and s.complete
              and x ->> 'by' = 'me' and x ->> 'kind' = p.kind
            limit 1)
    from manager_joker_plays p join season_competitions c on c.id = p.competition_id and c.locked
    union all
    select 'manager', t.kind, t.league_id, null
    from manager_express_transfers t
    where season_of((t.signed_at at time zone 'Europe/Paris')::date) = v_season
  )
  select j.game, j.kind, h.leagues, g.waiting - h.waiting, g.leagues - g.waiting + h.waiting,
         p.played, p.played_leagues, p.measured, p.points, p.winners
  from jokers j
  cross join lateral (
    select count(*)::int as leagues, (count(*) filter (where o.waiting))::int as waiting
    from open_leagues o where o.game = j.game) g
  cross join lateral (
    select count(*)::int as leagues, (count(*) filter (where o.waiting))::int as waiting
    from held o where o.game = j.game and o.kind = j.kind) h
  cross join lateral (
    select count(*)::int as played,
           (count(distinct k.league_id) filter (
             where exists (select 1 from open_leagues o
                           where o.game = k.game and o.id = k.league_id)))::int as played_leagues,
           count(k.change)::int as measured,
           round(avg(k.change), 1) as points,
           (count(*) filter (where case when k.kind in ('sabotage', 'false_start')
                                        then k.change < 0 else k.change > 0 end))::int as winners
    from cards k where k.game = j.game and k.kind = j.kind) p
  order by j.game desc, j.position;
end $$;
