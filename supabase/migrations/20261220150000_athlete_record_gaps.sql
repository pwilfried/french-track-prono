-- #1319: a record typed by the admin (verified, source 'admin') is never replaced by Wikidata
-- (already so since 20261123140000_athletes_wikidata.sql). Now, when the script reads a different
-- value for it, the gap is kept instead of dropped, for the admin to settle in one tap:
--   * keep  : the manual value stays; no more alert while the value read does not change;
--   * take  : the value read replaces it (unverified, it follows its source again);
--   * reopen: undoes keep or take (the manual value comes back), the « Annuler » of the page.
-- athlete_records.source also admits 'world_athletics' (#1392), so that column changes once.
-- Error codes: 42501 not an admin, 22023 invalid choice.

alter table athlete_records drop constraint athlete_records_source_check;
alter table athlete_records add constraint athlete_records_source_check
  check (source in ('admin', 'results', 'wikidata', 'world_athletics'));

-- One gap per protected record: the last value a source read for it. Read by the admin only.
create table athlete_record_gaps (
  athlete_id   uuid not null,
  discipline   text not null,
  kind         text not null check (kind in ('pr', 'sb')),
  source       text not null check (source in ('wikidata', 'world_athletics')),
  mark         text not null check (char_length(mark) between 1 and 40),
  mark_value   numeric not null,
  record_date  date,
  meeting_name text check (char_length(meeting_name) <= 200),
  read_at      timestamptz not null default now(),
  -- null: to settle; kept: the manual value stays; taken: the value read replaced it.
  settled      text check (settled in ('kept', 'taken')),
  -- The record « take » replaced, to put it back on « reopen ».
  previous     jsonb,
  primary key (athlete_id, discipline, kind),
  foreign key (athlete_id, discipline, kind)
    references athlete_records (athlete_id, discipline, kind) on delete cascade
);

-- The open gaps, for the « À faire » of the dashboard.
create index athlete_record_gaps_open on athlete_record_gaps (athlete_id) where settled is null;

alter table athlete_record_gaps enable row level security;
create policy admin_read on athlete_record_gaps for select to authenticated using (is_admin());
revoke all on athlete_record_gaps from anon;
revoke insert, update, delete, truncate on athlete_record_gaps from authenticated;

-- The admin types a record. A gap whose value is now the manual one is gone; a taken gap is
-- gone too (the admin decided again). A kept gap stays kept.
create or replace function admin_set_athlete_record(
  p_athlete uuid, p_discipline text, p_kind text, p_mark text, p_value numeric, p_date date
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_kind not in ('pr', 'sb') then
    raise exception 'only PR and SB are entered here' using errcode = '22023';
  end if;
  if p_mark is null or p_mark = '' then
    delete from athlete_records where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind;
  else
    insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source)
    values (p_athlete, p_discipline, p_kind, p_mark, p_value, p_date, true, 'admin')
    on conflict (athlete_id, discipline, kind) do update
      set mark = excluded.mark, mark_value = excluded.mark_value,
          record_date = excluded.record_date, meeting_name = null, verified = true, source = 'admin';
    delete from athlete_record_gaps g
    where g.athlete_id = p_athlete and g.discipline = p_discipline and g.kind = p_kind
      and (g.settled = 'taken' or g.mark_value = p_value);
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind, 'mark', p_mark));
end $$;

-- Same as before, plus the gaps Wikidata read: they go with the item.
create or replace function private.forget_wikidata(p_athlete uuid, p_status text) returns void
language sql security definer set search_path = public as $$
  update athletes set wikidata_id = null, birth_date = null, wikipedia_url = null, wikidata_status = p_status
  where id = p_athlete;
  delete from athlete_wikidata_candidates where athlete_id = p_athlete;
  delete from athlete_record_gaps where athlete_id = p_athlete and source = 'wikidata';
  delete from athlete_records where athlete_id = p_athlete and source = 'wikidata' and not verified;
$$;

-- The script: a PB read on the item the athlete is linked to. As before for an unverified PR.
-- A verified PR is never replaced: a different value is kept as a gap (a kept one alerts again
-- only when the value read changes); the same value clears the gap. True when the PR is written.
create or replace function admin_wikidata_save_record(
  p_athlete uuid, p_wikidata_id text, p_discipline text, p_mark text, p_value numeric,
  p_date date, p_meeting text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  written int;
  protected numeric;
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if not exists (select 1 from athletes where id = p_athlete and wikidata_id = p_wikidata_id) then
    return false;
  end if;
  select r.mark_value into protected from athlete_records r
  where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = 'pr' and r.verified;
  if found then
    if protected = p_value then
      delete from athlete_record_gaps
      where athlete_id = p_athlete and discipline = p_discipline and kind = 'pr';
    else
      insert into athlete_record_gaps as g
        (athlete_id, discipline, kind, source, mark, mark_value, record_date, meeting_name)
      values (p_athlete, p_discipline, 'pr', 'wikidata', p_mark, p_value, p_date, left(p_meeting, 200))
      on conflict (athlete_id, discipline, kind) do update
        set source = excluded.source, mark = excluded.mark, mark_value = excluded.mark_value,
            record_date = excluded.record_date, meeting_name = excluded.meeting_name, read_at = now(),
            settled = case when g.mark_value = excluded.mark_value then g.settled end,
            previous = case when g.mark_value = excluded.mark_value then g.previous end;
    end if;
    return false;
  end if;
  insert into athlete_records as r
    (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, verified, source)
  values (p_athlete, p_discipline, 'pr', p_mark, p_value, p_date, p_meeting, false, 'wikidata')
  on conflict (athlete_id, discipline, kind) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, source = 'wikidata'
    where not r.verified
      and (r.source is distinct from 'results'
           or is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
  get diagnostics written = row_count;
  return written > 0;
end $$;

-- The admin settles a gap: keep, take, or reopen (undo). False when there is nothing to do
-- (no gap, already settled, or not settled for reopen).
create function admin_settle_record_gap(
  p_athlete uuid, p_discipline text, p_kind text, p_choice text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  gap athlete_record_gaps%rowtype;
  rec athlete_records%rowtype;
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_choice is null or p_choice not in ('keep', 'take', 'reopen') then
    raise exception 'invalid choice' using errcode = '22023';
  end if;
  select * into gap from athlete_record_gaps
  where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
  for update;
  if not found or (p_choice = 'reopen') = (gap.settled is null) then
    return false;
  end if;
  select * into rec from athlete_records
  where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
  for update;

  if p_choice = 'keep' then
    update athlete_record_gaps set settled = 'kept'
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind;
  elsif p_choice = 'take' then
    update athlete_record_gaps
    set settled = 'taken',
        previous = jsonb_build_object('mark', rec.mark, 'mark_value', rec.mark_value,
          'record_date', rec.record_date, 'meeting_name', rec.meeting_name,
          'verified', rec.verified, 'source', rec.source)
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind;
    update athlete_records
    set mark = gap.mark, mark_value = gap.mark_value, record_date = gap.record_date,
        meeting_name = gap.meeting_name, verified = false, source = gap.source
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind;
  else
    if gap.settled = 'taken' and gap.previous is not null then
      update athlete_records
      set mark = gap.previous ->> 'mark', mark_value = (gap.previous ->> 'mark_value')::numeric,
          record_date = (gap.previous ->> 'record_date')::date,
          meeting_name = gap.previous ->> 'meeting_name',
          verified = (gap.previous ->> 'verified')::boolean, source = gap.previous ->> 'source'
      where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind;
    end if;
    update athlete_record_gaps set settled = null, previous = null
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind;
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind,
      'gap', p_choice, 'mark', gap.mark));
  return true;
end $$;

revoke execute on function admin_settle_record_gap(uuid, text, text, text) from public, anon;
grant execute on function admin_settle_record_gap(uuid, text, text, text) to authenticated;
