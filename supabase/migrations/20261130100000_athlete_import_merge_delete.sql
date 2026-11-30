-- #1214: the back-office creates athletes from a pasted list, merges a duplicate into the right
-- athlete and deletes an athlete never used. Every change is logged as « edit_athlete », with its
-- action (import, merge, delete) in the payload.
--
-- Error codes: 42501 not an admin; 22023 invalid input (a line without name, country or gender,
-- an athlete merged into itself); P0002 unknown athlete; 23503 the two athletes meet in the same
-- event or Manager team (merge), or the athlete is still used (delete).

-- Creates the athletes of a pasted list in one transaction, with their disciplines and marks (PB
-- and SB, not verified). The app matched the lines with the known athletes first; the slug gets
-- a number when taken. Returns how many athletes were created.
create function admin_import_athletes(p_athletes jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb;
  v_base text;
  v_slug text;
  v_n int;
  v_id uuid;
  v_count int := 0;
begin
  if not is_admin() then
    raise exception 'only an admin can add athletes' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array' or jsonb_array_length(p_athletes) > 500 then
    raise exception 'a list of at most 500 athletes' using errcode = '22023';
  end if;
  for v_row in select value from jsonb_array_elements(p_athletes) loop
    if coalesce(btrim(v_row ->> 'name'), '') = ''
       or char_length(v_row ->> 'name') > 80
       or coalesce(v_row ->> 'country', '') !~ '^[A-Z]{3}$'
       or coalesce(v_row ->> 'gender', '') not in ('F', 'M', 'X')
       or coalesce(v_row ->> 'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
      raise exception 'an athlete needs a name, a country and a gender' using errcode = '22023';
    end if;
    v_base := v_row ->> 'slug';
    v_slug := v_base;
    v_n := 1;
    while exists (select 1 from athletes where slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    insert into athletes (slug, name, country_code, gender)
    values (v_slug, btrim(v_row ->> 'name'), v_row ->> 'country', v_row ->> 'gender')
    returning id into v_id;
    insert into athlete_disciplines (athlete_id, discipline, is_primary)
    select v_id, d ->> 'discipline', coalesce((d ->> 'primary')::boolean, false)
    from jsonb_array_elements(coalesce(v_row -> 'disciplines', '[]')) d
    on conflict do nothing;
    insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, verified, source)
    select v_id, r ->> 'discipline', r ->> 'kind', r ->> 'mark', (r ->> 'value')::numeric, false, 'admin'
    from jsonb_array_elements(coalesce(v_row -> 'records', '[]')) r
    where r ->> 'kind' in ('pr', 'sb')
    on conflict do nothing;
    v_count := v_count + 1;
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('action', 'import', 'created', v_count));
  return v_count;
end $$;

-- What keeps an athlete from being deleted: entered in an event (or given odds), a result or a
-- performance, a podium (player or FrenchTrack challenge), a Manager team (bids and lineups too).
create function private.athlete_uses(p_athlete uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when exists (select 1 from entries where athlete_id = p_athlete)
           or exists (select 1 from event_odds where athlete_id = p_athlete) then 'entries' end,
    case when exists (select 1 from event_performances where athlete_id = p_athlete)
           or exists (select 1 from results where athlete_id = p_athlete) then 'performances' end,
    case when exists (select 1 from predictions where p_athlete in (p1, p2, p3))
           or exists (select 1 from frenchtrack_picks where p_athlete in (p1, p2, p3))
         then 'predictions' end,
    case when exists (select 1 from manager_awards where athlete_id = p_athlete)
           or exists (select 1 from manager_bids where athlete_id = p_athlete)
           or exists (select 1 from manager_drafts where athlete_id = p_athlete)
           or exists (select 1 from manager_round_bids where athlete_id = p_athlete)
           or exists (select 1 from manager_lineups where p_athlete = any (athlete_ids))
           or exists (select 1 from manager_lineup_entries where athlete_id = p_athlete)
         then 'manager' end
  ], null)
$$;

-- Where a merge would put the same athlete twice: an event both are entered in (so a podium could
-- name both), or a Manager league where both are signed or lined up.
create function private.athlete_merge_conflicts(p_from uuid, p_into uuid)
returns table (kind text, competition text, discipline text, gender text, league text)
language sql stable security definer set search_path = public as $$
  select distinct 'event', c.name, e.discipline, e.gender::text, null::text
  from entries a
  join entries b on b.event_id = a.event_id and b.athlete_id = p_into
  join events e on e.id = a.event_id
  join competitions c on c.id = e.competition_id
  where a.athlete_id = p_from
  union
  select distinct 'manager', null, null, null, l.name
  from manager_leagues l
  where exists (select 1 from manager_awards a join manager_awards b
                  on b.league_id = a.league_id and b.athlete_id = p_into
                where a.league_id = l.id and a.athlete_id = p_from)
     or exists (select 1 from manager_lineups ml
                where ml.league_id = l.id and p_from = any (ml.athlete_ids)
                  and p_into = any (ml.athlete_ids))
     or exists (select 1 from manager_lineup_entries a join manager_lineup_entries b
                  on b.league_id = a.league_id and b.competition_id = a.competition_id
                 and b.user_id = a.user_id and b.athlete_id = p_into
                where a.league_id = l.id and a.athlete_id = p_from)
  order by 1, 2, 3, 4, 5
$$;

revoke execute on function private.athlete_uses(uuid) from public, anon, authenticated;
revoke execute on function private.athlete_merge_conflicts(uuid, uuid)
  from public, anon, authenticated;

-- The back-office reads them on the athlete page.
create function admin_athlete_uses(p_athlete uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can read this' using errcode = '42501';
  end if;
  return private.athlete_uses(p_athlete);
end $$;

create function admin_athlete_merge_conflicts(p_from uuid, p_into uuid)
returns table (kind text, competition text, discipline text, gender text, league text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can read this' using errcode = '42501';
  end if;
  return query select * from private.athlete_merge_conflicts(p_from, p_into);
end $$;

-- Deletes an athlete nobody used (a typo, a duplicate never entered).
create function admin_delete_athlete(p_athlete uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if not is_admin() then
    raise exception 'only an admin can delete an athlete' using errcode = '42501';
  end if;
  select name into v_name from athletes where id = p_athlete for update;
  if v_name is null then
    raise exception 'unknown athlete' using errcode = 'P0002';
  end if;
  if cardinality(private.athlete_uses(p_athlete)) > 0 then
    raise exception 'the athlete is used' using errcode = '23503';
  end if;
  delete from athletes where id = p_athlete;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('action', 'delete', 'athlete', p_athlete, 'name', v_name));
end $$;

-- Merges the duplicate p_from into p_into, in one transaction: everything that points to the
-- duplicate moves to the athlete kept (start lists, results and performances, odds, podiums of the
-- players and of FrenchTrack, Manager bids, teams, lineups, jokers and scores, disciplines, records,
-- Wikidata link), then the duplicate is deleted. Refused (23503) when the two meet in the same
-- event or Manager team: private.athlete_merge_conflicts says where. Locked podiums and lineups
-- move too: their lock triggers are set aside for this transaction only. Returns the slug kept.
create function admin_merge_athlete(p_from uuid, p_into uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_from athletes;
  v_into athletes;
begin
  if not is_admin() then
    raise exception 'only an admin can merge athletes' using errcode = '42501';
  end if;
  if p_from = p_into then
    raise exception 'an athlete cannot be merged into themselves' using errcode = '22023';
  end if;
  select * into v_from from athletes where id = p_from for update;
  select * into v_into from athletes where id = p_into for update;
  if v_from.id is null or v_into.id is null then
    raise exception 'unknown athlete' using errcode = 'P0002';
  end if;
  if exists (select 1 from private.athlete_merge_conflicts(p_from, p_into)) then
    raise exception 'the two athletes meet in the same event or team' using errcode = '23503';
  end if;

  alter table predictions disable trigger trg_prediction_lock;
  alter table manager_lineups disable trigger trg_manager_lineup_lock;
  alter table manager_lineup_entries disable trigger trg_manager_lineup_entry_lock;

  -- The athlete first (the start lists below add disciplines of their own): the disciplines
  -- and competitions they did not have, the records (a verified one wins).
  insert into athlete_disciplines (athlete_id, discipline, is_primary)
  select p_into, d.discipline,
         d.is_primary and not exists (select 1 from athlete_disciplines k
                                      where k.athlete_id = p_into and k.is_primary)
  from athlete_disciplines d where d.athlete_id = p_from
  on conflict (athlete_id, discipline) do nothing;
  insert into competition_athletes (competition_id, athlete_id)
  select competition_id, p_into from competition_athletes where athlete_id = p_from
  on conflict do nothing;
  insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date,
                               meeting_name, verified, source)
  select p_into, discipline, kind, mark, mark_value, record_date, meeting_name, verified, source
  from athlete_records where athlete_id = p_from
  on conflict (athlete_id, discipline, kind) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, verified = true, source = excluded.source
    where not athlete_records.verified and excluded.verified;

  -- Start lists: the athlete kept is entered where the duplicate was, what points to these
  -- entries follows, then the duplicate's entries go.
  insert into entries (event_id, athlete_id, season_best)
  select event_id, p_into, season_best from entries where athlete_id = p_from;
  update results set athlete_id = p_into where athlete_id = p_from;
  update event_performances set athlete_id = p_into where athlete_id = p_from;
  update predictions
     set p1 = case when p1 = p_from then p_into else p1 end,
         p2 = case when p2 = p_from then p_into else p2 end,
         p3 = case when p3 = p_from then p_into else p3 end
   where p_from in (p1, p2, p3);
  update frenchtrack_picks
     set p1 = case when p1 = p_from then p_into else p1 end,
         p2 = case when p2 = p_from then p_into else p2 end,
         p3 = case when p3 = p_from then p_into else p3 end
   where p_from in (p1, p2, p3);
  delete from entries where athlete_id = p_from;
  delete from event_odds o where o.athlete_id = p_from
    and exists (select 1 from event_odds k where k.event_id = o.event_id and k.athlete_id = p_into);
  update event_odds set athlete_id = p_into where athlete_id = p_from;
  update bonus_answers set answer = p_into::text where answer = p_from::text;
  update bonus_questions set correct_answer = p_into::text where correct_answer = p_from::text;

  -- The Wikidata link, the birth date and the Manager price when the athlete kept has none.
  if v_into.wikidata_id is null and v_from.wikidata_id is not null then
    update athletes set wikidata_id = null, wikidata_status = 'unknown' where id = p_from;
    update athletes
       set wikidata_id = v_from.wikidata_id, wikidata_status = 'linked',
           wikipedia_url = coalesce(wikipedia_url, v_from.wikipedia_url)
     where id = p_into;
  end if;
  update athletes
     set birth_date = coalesce(birth_date, v_from.birth_date),
         manager_price = coalesce(manager_price, v_from.manager_price)
   where id = p_into;

  -- French Track Manager.
  update manager_awards set athlete_id = p_into where athlete_id = p_from;
  delete from manager_bids b where b.athlete_id = p_from
    and exists (select 1 from manager_bids k where k.league_id = b.league_id
                and k.user_id = b.user_id and k.athlete_id = p_into);
  update manager_bids set athlete_id = p_into where athlete_id = p_from;
  delete from manager_drafts b where b.athlete_id = p_from
    and exists (select 1 from manager_drafts k where k.league_id = b.league_id
                and k.user_id = b.user_id and k.athlete_id = p_into);
  update manager_drafts set athlete_id = p_into where athlete_id = p_from;
  delete from manager_round_bids b where b.athlete_id = p_from
    and exists (select 1 from manager_round_bids k where k.league_id = b.league_id
                and k.round = b.round and k.user_id = b.user_id and k.athlete_id = p_into);
  update manager_round_bids set athlete_id = p_into where athlete_id = p_from;
  update manager_lineups set athlete_ids = array_replace(athlete_ids, p_from, p_into)
   where p_from = any (athlete_ids);
  update manager_lineup_entries set athlete_id = p_into where athlete_id = p_from;
  update manager_lineup_entries set substitute_id = p_into where substitute_id = p_from;
  update manager_joker_plays set athlete_id = p_into where athlete_id = p_from;
  update manager_joker_plays set replaced_id = p_into where replaced_id = p_from;
  update manager_express_transfers set out_id = p_into where out_id = p_from;
  update manager_express_transfers set in_id = p_into where in_id = p_from;
  update manager_scores
     set athletes = replace(athletes::text, p_from::text, p_into::text)::jsonb
   where athletes::text like '%' || p_from::text || '%';
  update manager_honours
     set players = replace(players::text, p_from::text, p_into::text)::jsonb
   where players::text like '%' || p_from::text || '%';

  alter table predictions enable trigger trg_prediction_lock;
  alter table manager_lineups enable trigger trg_manager_lineup_lock;
  alter table manager_lineup_entries enable trigger trg_manager_lineup_entry_lock;

  delete from athletes where id = p_from;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('action', 'merge', 'athlete', p_from, 'name', v_from.name,
                       'into', p_into, 'into_name', v_into.name));
  return v_into.slug;
end $$;

revoke execute on function admin_import_athletes(jsonb) from public, anon;
revoke execute on function admin_athlete_uses(uuid) from public, anon;
revoke execute on function admin_athlete_merge_conflicts(uuid, uuid) from public, anon;
revoke execute on function admin_delete_athlete(uuid) from public, anon;
revoke execute on function admin_merge_athlete(uuid, uuid) from public, anon;
grant execute on function admin_import_athletes(jsonb) to authenticated;
grant execute on function admin_athlete_uses(uuid) to authenticated;
grant execute on function admin_athlete_merge_conflicts(uuid, uuid) to authenticated;
grant execute on function admin_delete_athlete(uuid) to authenticated;
grant execute on function admin_merge_athlete(uuid, uuid) to authenticated;
