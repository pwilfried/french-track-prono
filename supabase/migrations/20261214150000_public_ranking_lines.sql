-- #1357, part B (pentest of 12 Dec., owner's decision of 14 Dec.): a visitor no longer reads
-- score_events nor profiles. Those rows hold each player's auth id (user_id, id), which let anyone
-- list the players and probe them one by one. The general ranking a visitor sees (#573) is read
-- through public_ranking_lines() instead: what the ranking shows, never a player's id.

drop policy anon_read on score_events;
drop policy anon_read on profiles;
revoke select on score_events from anon;
revoke select on profiles from anon;

-- No policy open to anon calls is_blocked any more: a visitor needs no right on it.
revoke execute on function private.is_blocked(uuid) from anon;

-- The score lines of a competition as the public ranking shows them: the player by their pseudo
-- (unique whatever the case), their bib and validated club, the points and what makes them, the
-- event. A blocked player stays out. Capped: never more than 20 000 lines per call.
create function public.public_ranking_lines(p_competition text)
returns table (
  pseudo      text,
  bib_number  smallint,
  bib_color   text,
  club_id     uuid,
  club_name   text,
  points      int,
  detail      jsonb,
  event_id    uuid,
  starts_at   timestamptz,
  lock_at     timestamptz,
  family      text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.pseudo, p.bib_number, p.bib_color, c.id, c.name, s.points,
         -- Only what the ranking reads of the detail (#1090, #1248).
         jsonb_strip_nulls(jsonb_build_object(
           'reasons', s.detail -> 'reasons',
           'jokers', s.detail -> 'jokers',
           'winnerMark', s.detail -> 'winnerMark')),
         s.event_id, e.starts_at, e.lock_at, d.family
  from competitions co
  join score_events s on s.competition_id = co.id
  join events e on e.id = s.event_id
  join profiles p on p.id = s.user_id
  left join disciplines d on d.name = e.discipline
  left join clubs c on c.id = p.club_id and c.validated
  where co.slug = p_competition
    and p.blocked_at is null
  order by e.starts_at, s.event_id, p.pseudo
  limit 20000
$$;
revoke execute on function public.public_ranking_lines(text) from public, anon, authenticated;
grant execute on function public.public_ranking_lines(text) to anon, authenticated;
