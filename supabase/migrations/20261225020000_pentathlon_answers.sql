-- #1833 (boards/1833 overviews 1 to 4): a player answers the five questions of a championship
-- pentathlon, one at a time, from its opening until the start of the first event.
--
-- - `bonus_answers` is no longer written directly (`own_answers` was `for all`, points_awarded
--   included): only answer_pentathlon writes it, after checking the opening, the lock and the
--   answer. A player reads their own answers only.
-- - my_pentathlon: the page of the player, never with the right answer.
-- - pentathlon_athletes: the athletes entered in the competition, for an « athlete » question.
--
-- How an answer is written (the right answers of #2340 follow it): a number from 0 to 999 without
-- leading zero; the text of a choice; the three capital letters of a country; the id of an
-- athlete; the animal of a family (src/domain/band.ts) or `none`; `yes` or `no`.
--
-- Error codes: FT108 the pentathlon is not open (unknown, draft, before its opening); FT109 its
-- first event has started; FT110 not an answer to this question.

alter table bonus_answers
  add constraint bonus_answers_answer_check check (char_length(answer) between 1 and 60);

drop policy own_answers on bonus_answers;
create policy read_own on bonus_answers for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on bonus_answers from anon, authenticated;
grant select on bonus_answers to authenticated;

-- True once the players see the pentathlon of a competition, before and after its lock: published,
-- opened (midnight, Paris time), in a published competition with at least one event.
create function private.open_pentathlon(p_competition uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from pentathlons p join competitions c on c.id = p.competition_id
    where p.competition_id = p_competition and p.published_at is not null and not c.is_draft
      and (p.opens_on::timestamp at time zone 'Europe/Paris') <= now()
      and pentathlon_lock_at(p.competition_id) is not null)
$$;
revoke execute on function private.open_pentathlon(uuid) from public, anon, authenticated;

-- The pentathlon of a competition with the player's own answers; null while it is not open.
create function my_pentathlon(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'lock_at', pentathlon_lock_at(c.id),
    'questions', (
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'label', q.label, 'answer_type', q.answer_type, 'help', q.help,
        'choices', q.choices, 'points', q.points, 'points_per_gap', q.points_per_gap,
        'answer', a.answer,
        'athlete', (select jsonb_build_object('name', t.name, 'country_code', t.country_code)
                    from athletes t where q.answer_type = 'athlete' and t.id::text = a.answer)
      ) order by q.position)
      from bonus_questions q
      left join bonus_answers a on a.question_id = q.id and a.user_id = auth.uid()
      where q.competition_id = c.id))
  from competitions c
  where c.slug = p_slug and auth.uid() is not null and private.open_pentathlon(c.id)
$$;
revoke execute on function my_pentathlon(text) from public, anon;
grant execute on function my_pentathlon(text) to authenticated;

-- Up to 8 athletes entered in the competition whose name holds the search, or whose country is one
-- of p_countries (the app knows the French names), the best known (Manager price) first.
create function pentathlon_athletes(p_slug text, p_query text, p_countries text[])
returns table (id uuid, name text, country_code text, disciplines text[])
language plpgsql stable security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_query       text := lower(unaccent(btrim(coalesce(p_query, ''))));
  v_competition uuid;
begin
  if char_length(v_query) > 40 or coalesce(cardinality(p_countries), 0) > 300 then
    raise exception 'invalid athlete search' using errcode = '22023';
  end if;
  select c.id into v_competition from competitions c where c.slug = p_slug;
  if not private.open_pentathlon(v_competition) then
    return;
  end if;
  return query
  select a.id, a.name, a.country_code::text,
         array(select distinct e.discipline from entries n join events e on e.id = n.event_id
               where n.athlete_id = a.id and e.competition_id = v_competition
               order by e.discipline)
  from competition_athletes ca join athletes a on a.id = ca.athlete_id
  where ca.competition_id = v_competition and a.kind = 'athlete'
    and (v_query = '' or strpos(lower(unaccent(a.name)), v_query) > 0
         or a.country_code = any (p_countries))
  order by a.manager_price desc nulls last, a.name, a.id
  limit 8;
end $$;
revoke execute on function pentathlon_athletes(text, text, text[]) from public, anon;
grant execute on function pentathlon_athletes(text, text, text[]) to authenticated;

-- Saves the player's answer to one question, or replaces it.
create function answer_pentathlon(p_question uuid, p_answer text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user     uuid := auth.uid();
  v_question bonus_questions;
  v_valid    boolean;
begin
  if v_user is null then
    raise exception 'sign in to answer' using errcode = '42501';
  end if;
  if private.is_blocked(v_user) then
    raise exception 'account blocked' using errcode = 'FT014';
  end if;
  select * into v_question from bonus_questions where id = p_question;
  if not private.open_pentathlon(v_question.competition_id) then
    raise exception 'this pentathlon is not open' using errcode = 'FT108';
  end if;
  if pentathlon_lock_at(v_question.competition_id) <= now() then
    raise exception 'the first event has started' using errcode = 'FT109';
  end if;
  v_valid := case v_question.answer_type
    when 'number' then p_answer ~ '^(0|[1-9][0-9]{0,2})$'
    when 'choice' then p_answer = any (v_question.choices)
    when 'country' then p_answer ~ '^[A-Z]{3}$'
    when 'athlete' then exists (
      select 1 from competition_athletes ca join athletes a on a.id = ca.athlete_id
      where ca.competition_id = v_question.competition_id and a.kind = 'athlete'
        and a.id::text = p_answer)
    when 'family' then p_answer in ('guepard', 'impala', 'lievre', 'kangourou', 'chat', 'ours',
                                    'renard', 'none')
    when 'yes_no' then p_answer in ('yes', 'no')
  end;
  if not coalesce(v_valid, false) then
    raise exception 'not an answer to this question' using errcode = 'FT110';
  end if;
  insert into bonus_answers (question_id, user_id, answer) values (p_question, v_user, p_answer)
  on conflict (question_id, user_id) do update set answer = excluded.answer;
end $$;
revoke execute on function answer_pentathlon(uuid, text) from public, anon;
grant execute on function answer_pentathlon(uuid, text) to authenticated;

-- As in 20261130100000_athlete_import_merge_delete.sql; an answer to a pentathlon counts as a
-- prediction: the athlete is not deleted under it.
create or replace function private.athlete_uses(p_athlete uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when exists (select 1 from entries where athlete_id = p_athlete)
           or exists (select 1 from event_odds where athlete_id = p_athlete) then 'entries' end,
    case when exists (select 1 from event_performances where athlete_id = p_athlete)
           or exists (select 1 from results where athlete_id = p_athlete) then 'performances' end,
    case when exists (select 1 from predictions where p_athlete in (p1, p2, p3))
           or exists (select 1 from frenchtrack_picks where p_athlete in (p1, p2, p3))
           or exists (select 1 from bonus_answers where answer = p_athlete::text)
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
revoke execute on function private.athlete_uses(uuid) from public, anon, authenticated;
