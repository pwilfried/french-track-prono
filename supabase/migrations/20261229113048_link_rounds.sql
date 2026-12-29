-- Each round leads to the next (#3048). `events.parent_id` was read (a final waits for its rounds,
-- « Qualifier pour le tour suivant ») but no screen wrote it: finals opened without their finalists.
-- Now a round is linked by itself to the next one of its race (same competition, discipline and
-- gender) when there is only one; when there are several, the admin chooses.

-- Links the rounds of a race. The next round is of the nearest later kind the race has (a heat
-- leads to the quarter-finals, else to the semi-finals, else to the final). `p_new`: the events
-- just added or changed. When they give a second choice where there was one, the link was not a
-- choice of the admin: it is taken off.
create function private.link_rounds(p_competition uuid, p_discipline text, p_gender text,
                                    p_new uuid[] default '{}')
returns void
language sql security definer set search_path = public as $$
  with race as (
    select e.id, e.parent_id, array_position(array['series', 'quarter', 'semi', 'final'], e.round) as lap
    from events e
    where e.competition_id = p_competition and e.discipline = p_discipline and e.gender = p_gender
  ),
  choices as (
    select r.id, r.parent_id,
      array_agg(n.id) filter (where n.id is not null) as open,
      count(n.id) filter (where n.id <> all (p_new)) as before
    from race r
    left join race n on n.lap = (select min(later.lap) from race later where later.lap > r.lap)
    group by r.id, r.parent_id
  ),
  linked as (
    select c.id,
      case when cardinality(c.open) = 1 then c.open[1]
           when c.parent_id = any (c.open) and (c.before <> 1 or c.id = any (p_new)) then c.parent_id
      end as next
    from choices c
  )
  update events e set parent_id = l.next
  from linked l where e.id = l.id and e.parent_id is distinct from l.next
$$;

create function private.link_added_rounds() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform private.link_rounds(a.competition_id, a.discipline, a.gender, a.ids)
  from (select competition_id, discipline, gender, array_agg(id) as ids from added
        group by competition_id, discipline, gender) a;
  return null;
end $$;

create function private.link_changed_round() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform private.link_rounds(new.competition_id, new.discipline, new.gender, array[new.id]);
  return null;
end $$;

create function private.link_rounds_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform private.link_rounds(d.competition_id, d.discipline, d.gender)
  from (select distinct competition_id, discipline, gender from deleted) d;
  return null;
end $$;

create trigger trg_link_rounds_added after insert on events
  referencing new table as added for each statement execute function private.link_added_rounds();
create trigger trg_link_rounds_changed after update of round on events
  for each row when (old.round is distinct from new.round)
  execute function private.link_changed_round();
-- After the foreign key has emptied the links to the deleted event.
create trigger trg_link_rounds_left after delete on events
  referencing old table as deleted for each statement execute function private.link_rounds_left();

revoke execute on function private.link_rounds(uuid, text, text, uuid[]) from public, anon, authenticated;
revoke execute on function private.link_added_rounds() from public, anon, authenticated;
revoke execute on function private.link_changed_round() from public, anon, authenticated;
revoke execute on function private.link_rounds_left() from public, anon, authenticated;

-- The rounds to run before an event: those leading to it, from one to the next. A final also waits
-- for the rounds of its race that lead nowhere yet (the admin has not chosen): a heat left out must
-- not open it. The same rule for the screens: `roundsBefore`, src/domain/rounds.ts.
create function private.rounds_before(p_event uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  with recursive before as (
    (select r.id from events r where r.parent_id = p_event
     union
     select r.id from events e
     join events r on r.competition_id = e.competition_id and r.discipline = e.discipline
                  and r.gender = e.gender and r.round <> 'final' and r.parent_id is null
     where e.id = p_event and e.round = 'final')
    union
    select r.id from before b join events r on r.parent_id = b.id
  )
  select id from before
$$;
revoke execute on function private.rounds_before(uuid) from public, anon, authenticated;

create or replace function public.is_predictable(p_event uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select e.round = 'final'
     and not c.is_draft
     and e.cancelled_at is null
     and not exists (select 1 from private.rounds_before(e.id) b(id) join events r on r.id = b.id
                     where r.status <> 'finished')
     and (not c.odds_enabled or exists (select 1 from event_odds o where o.event_id = e.id))
  from events e join competitions c on c.id = e.competition_id where e.id = p_event
$$;

-- The admin chooses the next round of a round when its race has several (two semi-finals).
create function public.admin_set_next_round(p_slug text, p_next text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event events;
  v_next events;
begin
  if not is_admin() then
    raise exception 'only an admin links the rounds' using errcode = '42501';
  end if;
  select * into v_event from events where slug = p_slug for update;
  if v_event.id is null then
    raise exception 'unknown event' using errcode = 'FT004';
  end if;
  select n.* into v_next from events n
  where n.slug = p_next and n.competition_id = v_event.competition_id
    and n.discipline = v_event.discipline and n.gender = v_event.gender
    and n.round = (
      select l.round from events l
      where l.competition_id = v_event.competition_id and l.discipline = v_event.discipline
        and l.gender = v_event.gender
        and array_position(array['series', 'quarter', 'semi', 'final'], l.round)
          > array_position(array['series', 'quarter', 'semi', 'final'], v_event.round)
      order by array_position(array['series', 'quarter', 'semi', 'final'], l.round) limit 1);
  if v_next.id is null then
    raise exception 'not a next round of this event' using errcode = '22023';
  end if;
  update events set parent_id = v_next.id where id = v_event.id;
  perform private.log_admin_action('edit_competition', v_event.id,
    jsonb_build_object('event', p_slug, 'next_round', p_next));
end $$;
revoke execute on function public.admin_set_next_round(text, text) from public, anon;
grant execute on function public.admin_set_next_round(text, text) to authenticated;

-- The competitions already typed in.
select private.link_rounds(r.competition_id, r.discipline, r.gender)
from (select distinct competition_id, discipline, gender from events where round <> 'final') r;
