-- The records of a duplicate keep, once merged, the result they come from and what they had replaced
-- (#2800). Until now they were copied without them: correcting the result no longer corrected the
-- record, and unlinking the page of a mark read did not give back the record it had replaced.

-- What stood before a record ({ record, events }, as before_read and before_results keep it), with
-- these marks ({ event id: [marks] }) among those already known, however deep: they do not come out
-- when the record is put back.
create function private.before_knowing(p_before jsonb, p_marks jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  result jsonb;
  k text;
begin
  if jsonb_typeof(p_before) is distinct from 'object' then
    return p_before;
  end if;
  result := p_before || jsonb_build_object('events',
    coalesce(nullif(p_before -> 'events', 'null'), '{}') || p_marks);
  foreach k in array array['before_results', 'before_read'] loop
    if jsonb_typeof(result #> array['record', k]) = 'object' then
      result := jsonb_set(result, array['record', k],
        private.before_knowing(result #> array['record', k], p_marks));
    end if;
  end loop;
  return result;
end $$;
revoke execute on function private.before_knowing(jsonb, jsonb) from public, anon, authenticated;

-- As in 20261225030000_pentathlon_right_answers.sql, with the way back of the records.
create or replace function private.merge_athlete(p_from uuid, p_into uuid) returns text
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
  -- A page or an item the merge drops, the athlete kept having another one, takes its marks away.
  if v_into.world_athletics_id is not null and v_from.world_athletics_id is not null then
    perform private.forget_read_records(p_from, 'world_athletics');
  end if;
  if v_into.wikidata_id is not null and v_from.wikidata_id is not null then
    perform private.forget_read_records(p_from, 'wikidata');
  end if;
  -- The results of the other athlete do not come out under a verified record, nor when the admin
  -- had set them aside by hand (no record left).
  update athlete_records k
  set before_results = private.before_knowing(k.before_results, m.marks),
      before_read = private.before_knowing(k.before_read, m.marks)
  from (select d.discipline, private.marks_by_event(p_from, d.discipline) as marks
        from (select distinct discipline from athlete_records where athlete_id = p_into) d) m
  where k.athlete_id = p_into and m.discipline = k.discipline
    and (k.verified or not exists (
      select 1 from athlete_records d
      where d.athlete_id = p_from and d.discipline = k.discipline and d.kind = k.kind
        and d.surface = k.surface));
  insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value,
                               record_date, meeting_name, verified, source, result_event_id,
                               before_results, before_read)
  select p_into, r.discipline, r.kind, r.surface, r.mark, r.mark_value, r.record_date,
         r.meeting_name, r.verified, r.source, r.result_event_id,
         private.before_knowing(r.before_results, m.marks),
         private.before_knowing(r.before_read, m.marks)
  from athlete_records r
  join (select d.discipline, private.marks_by_event(p_into, d.discipline) as marks
        from (select distinct discipline from athlete_records where athlete_id = p_from) d) m
    on m.discipline = r.discipline
  where r.athlete_id = p_from
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, verified = true, source = excluded.source,
        result_event_id = excluded.result_event_id, before_results = excluded.before_results,
        before_read = excluded.before_read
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
  update bonus_questions
     set correct_answers = array(select distinct case when a = p_from::text then p_into::text else a end
                                 from unnest(correct_answers) a)
   where p_from::text = any (correct_answers);

  -- The Wikidata link, the birth date and the Manager price when the athlete kept has none.
  if v_into.wikidata_id is null and v_from.wikidata_id is not null then
    update athletes set wikidata_id = null, wikidata_status = 'unknown' where id = p_from;
    update athletes
       set wikidata_id = v_from.wikidata_id, wikidata_status = 'linked',
           wikipedia_url = coalesce(wikipedia_url, v_from.wikipedia_url)
     where id = p_into;
  end if;
  -- The World Athletics link too (#1392).
  if v_into.world_athletics_id is null and v_from.world_athletics_id is not null then
    update athletes set world_athletics_id = null, world_athletics_status = 'unknown'
     where id = p_from;
    update athletes
       set world_athletics_id = v_from.world_athletics_id, world_athletics_status = 'linked'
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
revoke execute on function private.merge_athlete(uuid, uuid) from public, anon, authenticated;
