-- « Annuler le reste de la compétition » (#2383): a storm stops the evening, the admin cancels every
-- final without a result at once, with one reason. Each one goes through admin_cancel_event (#2302).

-- The rule of what can still be cancelled, once: a podium, or a sheet begun, is a result.
create function private.event_has_result(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from results where event_id = p_event)
      or exists (select 1 from event_performances where event_id = p_event and status <> 'dns')
$$;
revoke execute on function private.event_has_result(uuid) from public, anon, authenticated;

-- Unchanged since #2302, but for the rule above.
create or replace function public.admin_cancel_event(p_slug text, p_reason text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event events;
  v_note text := case when p_reason = 'other' then nullif(btrim(p_note), '') end;
begin
  if not is_admin() then
    raise exception 'only an admin can cancel an event' using errcode = '42501';
  end if;
  select * into v_event from events where slug = p_slug for update;
  if v_event.id is null then
    raise exception 'unknown event' using errcode = 'FT004';
  end if;
  if v_event.cancelled_at is not null then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  if v_event.round <> 'final'
     or p_reason is null or p_reason not in ('weather', 'no_finisher', 'withdrawn', 'other')
     or (p_reason = 'other' and (v_note is null or char_length(v_note) > 80)) then
    raise exception 'a final is cancelled with a reason' using errcode = '22023';
  end if;
  if private.event_has_result(v_event.id) then
    raise exception 'the event has a result' using errcode = 'FT061';
  end if;
  -- The cards already back in a hand (a sabotage that missed) are not given back twice.
  update league_joker_plays j set returned_at = now()
  where j.event_id = v_event.id
    and not private.joker_given_back(j.league_id, j.user_id, j.event_id, j.kind);
  -- Points left by a result taken off since: 0 for everyone.
  delete from score_events where event_id = v_event.id;
  update frenchtrack_picks set points = null, scored_at = null where event_id = v_event.id;
  update events set status = 'finished', cancelled_at = now(), cancel_reason = p_reason,
                    cancel_note = v_note
  where id = v_event.id;
  insert into admin_actions (admin_id, action, event_id, payload, reason)
  select auth.uid(), 'cancel_event', v_event.id, to_jsonb(c), coalesce(v_note, p_reason)
  from admin_event_cancellation(v_event.id) c;
end $$;

-- The finals of a competition that « le reste » cancels.
create function private.finals_left(p_competition uuid) returns setof events
language sql stable security definer set search_path = public as $$
  select e.* from events e
  where e.competition_id = p_competition and e.round = 'final' and e.cancelled_at is null
    and not private.event_has_result(e.id)
$$;
revoke execute on function private.finals_left(uuid) from public, anon, authenticated;

-- What it changes, before it: the finals cancelled, the jokers given back, and the finals left as
-- they are (scored, or already cancelled). No row for an unknown competition.
create function public.admin_competition_cancellation(p_slug text)
returns table (finals int, jokers int, unchanged int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads a cancellation' using errcode = '42501';
  end if;
  return query
    select l.finals, l.jokers,
           (select count(*)::int from events e
            where e.competition_id = c.id and e.round = 'final') - l.finals
    from competitions c
    cross join lateral (
      select count(*)::int as finals, coalesce(sum(x.jokers), 0)::int as jokers
      from private.finals_left(c.id) f
      cross join lateral admin_event_cancellation(f.id) x) l
    where c.slug = p_slug;
end $$;
revoke execute on function public.admin_competition_cancellation(text) from public, anon;
grant execute on function public.admin_competition_cancellation(text) to authenticated;

-- All or nothing: one final refused undoes them all. Returns how many finals were cancelled.
create function public.admin_cancel_competition_rest(p_slug text, p_reason text,
                                                     p_note text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_competition uuid;
  v_final text;
  v_count int := 0;
begin
  if not is_admin() then
    raise exception 'only an admin can cancel a competition' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  -- Locked first, always in the same order: a result sent at the same time is waited for, then seen
  -- by the next query, and its final keeps its points.
  perform 1 from events where competition_id = v_competition and round = 'final'
  order by id for update;
  for v_final in select slug from private.finals_left(v_competition) order by starts_at, slug loop
    perform admin_cancel_event(v_final, p_reason, p_note);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke execute on function public.admin_cancel_competition_rest(text, text, text) from public, anon;
grant execute on function public.admin_cancel_competition_rest(text, text, text) to authenticated;
