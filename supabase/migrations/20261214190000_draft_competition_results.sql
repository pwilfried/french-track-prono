-- #1644, after #1305 and #1637: an admin who prepares a draft further (its result, its
-- performances, the FrenchTrack podium, the manager game) still hides it from visitors and players.
-- Choice: the reads follow 20261214160000_draft_competitions.sql (published rows for everyone, every
-- row for an admin) rather than forbidding the admin to prepare a draft. A record is drawn from a
-- result only once its competition is published; publishing draws the records of the results
-- already entered. A published competition reads as before.

-- Admins already read every result through admin_write (for all).
drop policy read_all on results;
create policy read_published on results for select to anon, authenticated
  using (exists (select 1 from events e join competitions c on c.id = e.competition_id
                 where e.id = event_id and not c.is_draft));

drop policy public_read on event_performances;
create policy read_published on event_performances for select to anon, authenticated
  using (exists (select 1 from events e join competitions c on c.id = e.competition_id
                 where e.id = event_id and not c.is_draft));
create policy admin_read_drafts on event_performances for select to authenticated
  using ((select is_admin()));

drop policy read_signed_in on manager_competitions;
create policy read_published on manager_competitions for select to authenticated
  using (exists (select 1 from competitions c where c.id = competition_id and not c.is_draft));
create policy admin_read_drafts on manager_competitions for select to authenticated
  using ((select is_admin()));

-- As in 20261123140000_athletes_wikidata.sql; a result of a draft gives no record yet.
create or replace function update_records_from_result() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  value numeric := parse_mark(new.mark);
  e record;
begin
  if value is null then
    return new;
  end if;
  select ev.discipline, ev.starts_at::date as day, c.name as meeting, c.is_draft into e
  from events ev join competitions c on c.id = ev.competition_id
  where ev.id = new.event_id;
  if e.is_draft then
    return new;
  end if;

  insert into athlete_records as r (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, source)
  values (new.athlete_id, e.discipline, 'pr', new.mark, value, e.day, e.meeting, 'results')
  on conflict (athlete_id, discipline, kind) do update
    set mark = excluded.mark, mark_value = excluded.mark_value,
        record_date = excluded.record_date, meeting_name = excluded.meeting_name, source = 'results'
    where is_better_mark(r.discipline, r.mark_value, excluded.mark_value);

  insert into athlete_records as r (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, source)
  values (new.athlete_id, e.discipline, 'sb', new.mark, value, e.day, e.meeting, 'results')
  on conflict (athlete_id, discipline, kind) do update
    set mark = excluded.mark, mark_value = excluded.mark_value,
        record_date = excluded.record_date, meeting_name = excluded.meeting_name, source = 'results'
    where extract(year from r.record_date) < extract(year from excluded.record_date)
       or (extract(year from r.record_date) = extract(year from excluded.record_date)
           and is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
  return new;
end $$;

-- As in 20261214160000_draft_competitions.sql; publishing draws the records of the results already
-- entered (the trigger above runs again on them). Error codes: 42501 not an admin, FT004 unknown
-- competition.
create or replace function admin_publish_competition(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if not is_admin() then
    raise exception 'only an admin can publish a competition' using errcode = '42501';
  end if;
  if not exists (select 1 from competitions where slug = p_slug) then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  update competitions set is_draft = false where slug = p_slug and is_draft returning name into v_name;
  if found then
    update results r set mark = r.mark
    from events e join competitions c on c.id = e.competition_id
    where e.id = r.event_id and c.slug = p_slug and r.mark is not null;
    perform private.log_admin_action('publish_competition', null,
      jsonb_build_object('competition', p_slug, 'name', v_name));
  end if;
end $$;

-- As in 20261205120000_athletics_season.sql, with private.is_blocked (20261214130000); a
-- FrenchTrack podium on a draft is not a challenge.
create or replace function frenchtrack_challenges(p_year int)
returns table (event_id uuid, slug text, discipline text, gender char(1), starts_at timestamptz,
               lock_at timestamptz, points int, mine int, scored_at timestamptz, scores int[])
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return query
    select e.id, e.slug, e.discipline, e.gender, e.starts_at, e.lock_at,
           case when e.lock_at <= now() then f.points end,
           case when e.lock_at <= now() and f.points is not null then
             (select s.points from score_events s
              where s.event_id = e.id and s.source = 'prediction' and s.user_id = auth.uid())
           end,
           case when e.lock_at <= now() and f.points is not null then f.scored_at end,
           case when e.lock_at <= now() and f.points is not null then
             array(select s.points from score_events s
                   where s.event_id = e.id and s.source = 'prediction'
                     and not private.is_blocked(s.user_id)
                   order by s.points)
           else '{}'::int[] end
    from frenchtrack_picks f
    join events e on e.id = f.event_id
    join competitions c on c.id = e.competition_id
    where season_of((e.starts_at at time zone 'Europe/Paris')::date) = p_year
      and not c.is_draft
    order by e.starts_at, e.id;
end $$;
