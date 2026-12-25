-- #2552: new bounds count for the marks typed afterwards only (#2379), but the app saves the podium
-- and the three marks together: a mark saved before the bounds refused any change of the podium.
-- A mark the player already predicted for the same athlete is kept, on whichever step he is now.
-- The same rule in the app: keptMark(), src/domain/podium-draft.ts.
--
-- Error code: FT031 (unchanged) a new or changed mark outside the range of the event's discipline.

create or replace function enforce_prediction_mark_range() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (
    select 1
    from (values (new.p1, new.m1), (new.p2, new.m2), (new.p3, new.m3)) n(athlete, mark)
    where not mark_in_range(new.event_id, n.mark)
      -- `old` is null on insert: nothing is kept.
      and not exists (
        select 1
        from (values (old.p1, old.m1), (old.p2, old.m2), (old.p3, old.m3)) o(athlete, mark)
        where old.event_id = new.event_id and o.athlete = n.athlete and o.mark = n.mark
      )
  ) then
    raise exception 'mark out of range' using errcode = 'FT031';
  end if;
  return new;
end $$;

-- A trigger function is executable by nobody through the API (#457).
revoke execute on function enforce_prediction_mark_range() from public, anon, authenticated;
