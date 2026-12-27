-- A page or an item no longer linked takes its waiting marks away too (#2786). Since #2304 and
-- #2765, a mark read elsewhere can wait under one of our results (before_results): unlinking left
-- it there, and correcting the result gave the athlete the record of someone else.

-- What a source gave an athlete: its gaps, its unverified records, its marks waiting under our
-- results. Nothing stands under those results any more; the events entered before them stay known.
create function private.forget_read_records(p_athlete uuid, p_source text) returns void
language sql security definer set search_path = public as $$
  delete from athlete_record_gaps where athlete_id = p_athlete and source = p_source;
  delete from athlete_records where athlete_id = p_athlete and source = p_source and not verified;
  update athlete_records set before_results = jsonb_set(before_results, '{record}', 'null')
  where athlete_id = p_athlete and before_results #>> '{record,source}' = p_source;
$$;
revoke execute on function private.forget_read_records(uuid, text) from public, anon, authenticated;

-- As in 20261220150000_athlete_record_gaps.sql, plus the waiting marks.
create or replace function private.forget_wikidata(p_athlete uuid, p_status text) returns void
language sql security definer set search_path = public as $$
  update athletes set wikidata_id = null, birth_date = null, wikipedia_url = null, wikidata_status = p_status
  where id = p_athlete;
  delete from athlete_wikidata_candidates where athlete_id = p_athlete;
  select private.forget_read_records(p_athlete, 'wikidata');
$$;

-- As in 20261220180000_athletes_world_athletics_admin.sql, plus the waiting marks.
create or replace function private.forget_world_athletics(p_athlete uuid, p_status text) returns void
language sql security definer set search_path = public as $$
  update athletes set world_athletics_id = null, world_athletics_status = p_status
  where id = p_athlete;
  delete from athlete_world_athletics_candidates where athlete_id = p_athlete;
  select private.forget_read_records(p_athlete, 'world_athletics');
$$;
