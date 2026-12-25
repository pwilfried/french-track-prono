-- #2340 (boards/1833 overview 8): the admin validates the right answers of a published pentathlon,
-- and the players get their points.
--
-- - `bonus_questions.correct_answers` replaces `correct_answer` (never used): on a tie, every right
--   answer counts. Null until validated; written as the players' answers are
--   (20261225020000_pentathlon_answers.sql).
-- - The points are computed by the domain (decision B, src/domain/pentathlon-result.ts), one value
--   per different answer: admin_validate_pentathlon_answer stores the right answers and the points
--   of every player at once. The same answers again change nothing and are not logged.
-- - admin_rank_pentathlon marks the final ranking as computed, once the five are validated. An
--   answer corrected afterwards gives new points, so a new ranking: it is the sum of the points.
-- - admin_pentathlon_answers: the page of the back-office, without the answer of any player by name.
--
-- Error codes: FT107 no published pentathlon or question; FT110 not a right answer to this
-- question; FT111 its first event has not started; FT112 an answer is still to validate; 22023 the
-- points do not cover the answers given.

alter table bonus_questions drop column correct_answer;
alter table bonus_questions
  add column correct_answers text[] check (cardinality(correct_answers) between 1 and 200);
-- When the final ranking was first computed.
alter table pentathlons add column ranked_at timestamptz;

-- As in 20261225010000_pentathlon_lock_stays.sql, with the new name of the right answers and the
-- final ranking: both are written after the publication.
create or replace function private.pentathlon_frozen() returns trigger
language plpgsql set search_path = public as $$
declare
  v_competition uuid := case when tg_op = 'INSERT' then new.competition_id else old.competition_id end;
  v_frozen      boolean;
begin
  if tg_table_name = 'pentathlons' then
    v_frozen := tg_op <> 'INSERT' and old.published_at is not null;
  else
    v_frozen := exists (select 1 from pentathlons
                        where competition_id = v_competition and published_at is not null);
  end if;
  if tg_op = 'DELETE' then
    -- Deleting the competition takes its pentathlon along.
    if not v_frozen or not exists (select 1 from competitions where id = v_competition) then
      return old;
    end if;
  elsif not v_frozen
        or (tg_op = 'UPDATE' and tg_table_name = 'bonus_questions'
            and (to_jsonb(new) - 'correct_answers') = (to_jsonb(old) - 'correct_answers'))
        or (tg_op = 'UPDATE' and tg_table_name = 'pentathlons'
            and (to_jsonb(new) - 'ranked_at') = (to_jsonb(old) - 'ranked_at'))
        or (tg_op = 'UPDATE' and tg_table_name = 'pentathlons'
            and (to_jsonb(new) - 'locked_at') = (to_jsonb(old) - 'locked_at')
            and (to_jsonb(new) ->> 'locked_at')::timestamptz
                <= coalesce((to_jsonb(old) ->> 'locked_at')::timestamptz, now())) then
    return new;
  end if;
  raise exception 'a published pentathlon does not change' using errcode = 'FT103';
end $$;
revoke execute on function private.pentathlon_frozen() from public, anon, authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices', 'set_club_min_players',
                    'edit_discipline_sheet', 'exclude_from_ranking', 'dismiss_podium_flag', 'set_trophy_witness',
                    'set_pentathlon_answer', 'rank_pentathlon',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- True when the text answers the question: the same rule for a player and for the right answer.
create function private.is_pentathlon_answer(p_question bonus_questions, p_answer text)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case p_question.answer_type
    when 'number' then p_answer ~ '^(0|[1-9][0-9]{0,2})$'
    when 'choice' then p_answer = any (p_question.choices)
    when 'country' then p_answer ~ '^[A-Z]{3}$'
    when 'athlete' then exists (
      select 1 from competition_athletes ca join athletes a on a.id = ca.athlete_id
      where ca.competition_id = p_question.competition_id and a.kind = 'athlete'
        and a.id::text = p_answer)
    when 'family' then p_answer in ('guepard', 'impala', 'lievre', 'kangourou', 'chat', 'ours',
                                    'renard', 'none')
    when 'yes_no' then p_answer in ('yes', 'no')
  end, false)
$$;
revoke execute on function private.is_pentathlon_answer(bonus_questions, text)
  from public, anon, authenticated;

-- As in 20261225020000_pentathlon_answers.sql, with the shared rule above.
create or replace function answer_pentathlon(p_question uuid, p_answer text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user     uuid := auth.uid();
  v_question bonus_questions;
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
  if not private.is_pentathlon_answer(v_question, p_answer) then
    raise exception 'not an answer to this question' using errcode = 'FT110';
  end if;
  insert into bonus_answers (question_id, user_id, answer) values (p_question, v_user, p_answer)
  on conflict (question_id, user_id) do update set answer = excluded.answer;
end $$;
revoke execute on function answer_pentathlon(uuid, text) from public, anon;
grant execute on function answer_pentathlon(uuid, text) to authenticated;

-- The page of the right answers: the lock and the final ranking, how many players answered, the
-- five questions with the right answers and every different answer given (no player named), the
-- athletes among the right answers, and the podium of each final. Null while no pentathlon is
-- published. FT004: an unknown slug.
create function admin_pentathlon_answers(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_competition uuid;
begin
  if not is_admin() then
    raise exception 'only an admin reads the right answers' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  return (
    select jsonb_build_object(
      'lock_at', pentathlon_lock_at(v_competition),
      'ranked_at', p.ranked_at,
      'players', (select count(distinct a.user_id)
                  from bonus_answers a join bonus_questions q on q.id = a.question_id
                  where q.competition_id = v_competition),
      'questions', (
        select jsonb_agg(jsonb_build_object(
          'id', q.id, 'label', q.label, 'answer_type', q.answer_type, 'help', q.help,
          'choices', q.choices, 'points', q.points, 'points_per_gap', q.points_per_gap,
          'right_answers', q.correct_answers,
          'given', array(select distinct a.answer from bonus_answers a where a.question_id = q.id
                         order by a.answer)) order by q.position)
        from bonus_questions q where q.competition_id = v_competition),
      'athletes', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
                                            'country_code', t.country_code) order by t.name)
        from athletes t
        where t.id::text in (
          select unnest(q.correct_answers) from bonus_questions q
          where q.competition_id = v_competition and q.answer_type = 'athlete')), '[]'::jsonb),
      'finals', coalesce((
        select jsonb_agg(jsonb_build_object(
          'family', d.family, 'starts_at', e.starts_at,
          'medallists', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', t.id, 'name', t.name, 'country_code', t.country_code, 'rank', r.rank,
              'team', t.kind <> 'athlete') order by r.rank, t.name)
            from results r join athletes t on t.id = r.athlete_id
            where r.event_id = e.id and r.rank <= 3), '[]'::jsonb)) order by e.starts_at, e.id)
        from events e left join disciplines d on d.name = e.discipline
        where e.competition_id = v_competition and e.round = 'final'), '[]'::jsonb))
    from pentathlons p
    where p.competition_id = v_competition and p.published_at is not null);
end $$;
revoke execute on function admin_pentathlon_answers(text) from public, anon;
grant execute on function admin_pentathlon_answers(text) to authenticated;

-- How right answers read in the Historique: the name of an athlete, else the answer as stored.
create function private.pentathlon_answers_text(p_question bonus_questions, p_answers text[])
returns text
language sql stable security definer set search_path = public as $$
  select string_agg(coalesce(t.name, a.answer), ', ' order by a.n)
  from unnest(p_answers) with ordinality a(answer, n)
  left join athletes t on p_question.answer_type = 'athlete' and t.id::text = a.answer
$$;
revoke execute on function private.pentathlon_answers_text(bonus_questions, text[])
  from public, anon, authenticated;

-- Validates the right answers of a question, or corrects them, and gives every player their points.
-- p_points: {answer: points} for each different answer given, computed by the domain. A changed
-- right answer is a line of the Historique, before and after.
create function admin_validate_pentathlon_answer(p_question uuid, p_answers text[], p_points jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_question bonus_questions;
  v_key      text;
begin
  if not is_admin() then
    raise exception 'only an admin validates an answer' using errcode = '42501';
  end if;
  -- One admin at a time: the right answers and the points always go together.
  select * into v_question from bonus_questions where id = p_question for update;
  if not found or not exists (select 1 from pentathlons
                              where competition_id = v_question.competition_id
                                and published_at is not null) then
    raise exception 'no such published question' using errcode = 'FT107';
  end if;
  if coalesce(pentathlon_lock_at(v_question.competition_id) > now(), true) then
    raise exception 'the players can still answer' using errcode = 'FT111';
  end if;
  if coalesce(cardinality(p_answers), 0) not between 1 and 200
     or (v_question.answer_type in ('number', 'yes_no') and cardinality(p_answers) > 1)
     or (select count(distinct a) from unnest(p_answers) a) <> cardinality(p_answers)
     or exists (select 1 from unnest(p_answers) a
                where not private.is_pentathlon_answer(v_question, a)) then
    raise exception 'not a right answer to this question' using errcode = 'FT110';
  end if;
  if jsonb_typeof(p_points) is distinct from 'object'
     or exists (select 1 from bonus_answers a
                where a.question_id = p_question
                  and (jsonb_typeof(p_points -> a.answer) is distinct from 'number'
                       or (p_points ->> a.answer)::numeric not between 0 and v_question.points
                       or (p_points ->> a.answer)::numeric % 1 <> 0)) then
    raise exception 'points missing or out of bounds' using errcode = '22023';
  end if;

  update bonus_answers a set points_awarded = (p_points ->> a.answer)::int
  where a.question_id = p_question
    and a.points_awarded is distinct from (p_points ->> a.answer)::int;

  -- The same answers in another order are the same answers.
  if v_question.correct_answers is not null
     and v_question.correct_answers @> p_answers and p_answers @> v_question.correct_answers then
    return;
  end if;
  update bonus_questions set correct_answers = p_answers where id = p_question;
  v_key := v_question.position || '_' || v_question.answer_type;
  perform private.log_admin_change('set_pentathlon_answer', null,
    jsonb_build_object('competition', v_question.competition_id, 'question', p_question),
    jsonb_build_object(v_key,
      private.pentathlon_answers_text(v_question, v_question.correct_answers)),
    jsonb_build_object(v_key, private.pentathlon_answers_text(v_question, p_answers)), false);
end $$;
revoke execute on function admin_validate_pentathlon_answer(uuid, text[], jsonb) from public, anon;
grant execute on function admin_validate_pentathlon_answer(uuid, text[], jsonb) to authenticated;

-- « Calculer le classement final »: the five answers validated. Again, it changes nothing.
create function admin_rank_pentathlon(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pentathlon pentathlons;
begin
  if not is_admin() then
    raise exception 'only an admin computes the ranking' using errcode = '42501';
  end if;
  select p.* into v_pentathlon from pentathlons p join competitions c on c.id = p.competition_id
  where c.slug = p_slug and p.published_at is not null for update of p;
  if not found then
    raise exception 'no published pentathlon' using errcode = 'FT107';
  end if;
  if exists (select 1 from bonus_questions
             where competition_id = v_pentathlon.competition_id and correct_answers is null) then
    raise exception 'an answer is still to validate' using errcode = 'FT112';
  end if;
  if v_pentathlon.ranked_at is not null then
    return;
  end if;
  update pentathlons set ranked_at = now() where competition_id = v_pentathlon.competition_id;
  perform private.log_admin_action('rank_pentathlon', null,
    jsonb_build_object('competition', v_pentathlon.competition_id));
end $$;
revoke execute on function admin_rank_pentathlon(text) from public, anon;
grant execute on function admin_rank_pentathlon(text) to authenticated;

-- As in 20261225020000_pentathlon_answers.sql; a right answer keeps its athlete too.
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
           or exists (select 1 from bonus_questions where p_athlete::text = any (correct_answers))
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

-- As in 20261220170000_athletes_world_athletics.sql, with the right answers of a pentathlon.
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
  insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value,
                               record_date, meeting_name, verified, source)
  select p_into, discipline, kind, surface, mark, mark_value, record_date, meeting_name, verified,
         source
  from athlete_records where athlete_id = p_from
  on conflict (athlete_id, discipline, kind, surface) do update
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
