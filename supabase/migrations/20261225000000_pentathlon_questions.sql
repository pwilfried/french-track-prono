-- The championship pentathlon (#2339, #1833, boards/1833 overview 7): five questions on the
-- season's major championship, set by the admin in the back-office and published once. Every
-- question is editable until the publication (text, answer type, choices, help, points, points
-- lost per gap); after it nothing moves, enforced by the database, even for an admin. Only the
-- right answer (#2340) is still written afterwards.
--
-- - `bonus_questions` (empty and never used until now) is completed: six answer types, points up
--   to 10 000, a position (always five questions), the choices (2 to 8) and the help line. Its
--   fixed `lock_at` goes: the lock follows the start of the competition's first event
--   (`pentathlon_lock_at`), also when the timetable changes before it starts.
-- - `pentathlons`: one row per competition, its opening date and its publication.
-- - A player reads a published pentathlon only, never a draft nor the right answer.
--
-- Error codes: FT103 a published pentathlon changed; FT104 not five valid questions at the
-- publication; FT105 choices of a question invalid (fewer than 2, more than 8, empty, too long or
-- twice the same); FT106 no event to lock on, or the opening not before the lock, or the lock
-- passed; FT107 no pentathlon to publish.

create table pentathlons (
  competition_id uuid primary key references competitions(id) on delete cascade,
  -- Opens to the players at midnight, Paris time, of this day.
  opens_on       date not null,
  published_at   timestamptz
);

delete from bonus_questions where true;
alter table bonus_questions drop column lock_at;
alter table bonus_questions drop constraint bonus_questions_answer_type_check;
alter table bonus_questions drop constraint bonus_questions_points_check;
alter table bonus_questions alter column points drop default;
alter table bonus_questions
  add column position       smallint not null check (position between 1 and 5),
  add column help           text check (help is null or char_length(help) <= 300),
  add column choices        text[],
  add column points_per_gap int,
  add constraint bonus_questions_competition_fk
    foreign key (competition_id) references pentathlons(competition_id) on delete cascade,
  add constraint bonus_questions_position_key unique (competition_id, position),
  add constraint bonus_questions_label_check check (char_length(btrim(label)) between 1 and 200),
  add constraint bonus_questions_answer_type_check
    check (answer_type in ('number', 'choice', 'country', 'athlete', 'family', 'yes_no')),
  add constraint bonus_questions_points_check check (points between 1 and 10000),
  -- Points lost per gap: a number only, never more than the points of a right answer.
  add constraint bonus_questions_gap_check
    check ((answer_type = 'number') = (points_per_gap is not null)
           and (points_per_gap is null or points_per_gap between 0 and points)),
  -- Proposed choices: a choice question only, 2 to 8 of them (each checked by the save).
  add constraint bonus_questions_choices_check
    check ((answer_type = 'choice') = (choices is not null)
           and (choices is null or cardinality(choices) between 2 and 8));

-- The lock of a pentathlon: the start of its competition's first event (null without any event).
create function pentathlon_lock_at(p_competition uuid) returns timestamptz
language sql stable set search_path = public as $$
  select min(starts_at) from events where competition_id = p_competition
$$;
revoke execute on function pentathlon_lock_at(uuid) from public, anon;
grant execute on function pentathlon_lock_at(uuid) to authenticated;

-- A player reads a published pentathlon and its questions, without the right answer; the admin
-- reads the drafts through admin_pentathlon. Nobody writes but the admin functions.
alter table pentathlons enable row level security;
create policy read_published on pentathlons for select to authenticated
  using (published_at is not null);
revoke all on pentathlons from anon, authenticated;
grant select on pentathlons to authenticated;

drop policy read_all on bonus_questions;
create policy read_published on bonus_questions for select to authenticated
  using (exists (select 1 from pentathlons p
                 where p.competition_id = bonus_questions.competition_id
                   and p.published_at is not null));
revoke all on bonus_questions from anon, authenticated;
grant select (id, competition_id, position, label, answer_type, help, choices, points,
              points_per_gap) on bonus_questions to authenticated;

-- Nothing moves once published, whoever writes (admin function, owner of the database): only the
-- right answer of a question is still set (#2340). A published row goes with its competition.
create function private.pentathlon_frozen() returns trigger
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
            and (to_jsonb(new) - 'correct_answer') = (to_jsonb(old) - 'correct_answer')) then
    return new;
  end if;
  raise exception 'a published pentathlon does not change' using errcode = 'FT103';
end $$;
revoke execute on function private.pentathlon_frozen() from public, anon, authenticated;

create trigger pentathlon_frozen before update or delete on pentathlons
  for each row execute function private.pentathlon_frozen();
create trigger pentathlon_frozen before insert or update or delete on bonus_questions
  for each row execute function private.pentathlon_frozen();

-- The back-office page: the pentathlon of a competition with its five questions and the right
-- answers, its opening, publication and lock; null while none was saved. FT004: an unknown slug.
create function admin_pentathlon(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_competition uuid;
begin
  if not is_admin() then
    raise exception 'only an admin reads a pentathlon draft' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  return (
    select jsonb_build_object(
      'opens_on', p.opens_on, 'published_at', p.published_at,
      'lock_at', pentathlon_lock_at(v_competition),
      'questions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'label', q.label, 'answer_type', q.answer_type, 'help', q.help, 'choices', q.choices,
          'points', q.points, 'points_per_gap', q.points_per_gap) order by q.position)
        from bonus_questions q where q.competition_id = v_competition), '[]'::jsonb))
    from pentathlons p where p.competition_id = v_competition);
end $$;
revoke execute on function admin_pentathlon(text) from public, anon;
grant execute on function admin_pentathlon(text) to authenticated;

-- Saves the draft: the opening day and the five questions, in order, replacing the previous draft.
-- p_questions: [{label, answer_type, help, choices, points, points_per_gap}]. The bounds are the
-- table checks (23514); FT105 choices; FT103 once published.
create function admin_save_pentathlon(p_slug text, p_opens_on date, p_questions jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition uuid;
  v_question    jsonb;
  v_choices     text[];
begin
  if not is_admin() then
    raise exception 'only an admin sets a pentathlon' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  if exists (select 1 from pentathlons
             where competition_id = v_competition and published_at is not null) then
    raise exception 'a published pentathlon does not change' using errcode = 'FT103';
  end if;
  if p_opens_on is null or jsonb_typeof(p_questions) is distinct from 'array'
     or jsonb_array_length(p_questions) <> 5 then
    raise exception 'five questions and an opening day' using errcode = 'FT104';
  end if;
  for v_question in select value from jsonb_array_elements(p_questions) loop
    if jsonb_typeof(v_question -> 'choices') = 'array' then
      v_choices := array(select btrim(c) from jsonb_array_elements_text(v_question -> 'choices') c);
      if cardinality(v_choices) not between 2 and 8
         or exists (select 1 from unnest(v_choices) c where char_length(c) not between 1 and 60)
         or (select count(distinct lower(c)) from unnest(v_choices) c) <> cardinality(v_choices) then
        raise exception 'invalid choices' using errcode = 'FT105';
      end if;
    elsif v_question ->> 'answer_type' = 'choice' then
      raise exception 'a choice question without choices' using errcode = 'FT105';
    end if;
  end loop;

  insert into pentathlons (competition_id, opens_on) values (v_competition, p_opens_on)
  on conflict (competition_id) do update set opens_on = excluded.opens_on;
  delete from bonus_questions where competition_id = v_competition;
  insert into bonus_questions (competition_id, position, label, answer_type, help, choices,
                               points, points_per_gap)
  select v_competition, q.n, btrim(q.value ->> 'label'), q.value ->> 'answer_type',
         nullif(btrim(q.value ->> 'help'), ''),
         case when jsonb_typeof(q.value -> 'choices') = 'array'
              then array(select btrim(c) from jsonb_array_elements_text(q.value -> 'choices') c)
         end,
         (q.value ->> 'points')::int, (q.value ->> 'points_per_gap')::int
  from jsonb_array_elements(p_questions) with ordinality as q(value, n);
end $$;
revoke execute on function admin_save_pentathlon(text, date, jsonb) from public, anon;
grant execute on function admin_save_pentathlon(text, date, jsonb) to authenticated;

-- Publishes the draft: five questions, an event to lock on, the opening before the lock, the lock
-- still ahead. Then nothing moves (pentathlon_frozen).
create function admin_publish_pentathlon(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition uuid;
  v_pentathlon  pentathlons;
  v_lock        timestamptz;
begin
  if not is_admin() then
    raise exception 'only an admin publishes a pentathlon' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  select * into v_pentathlon from pentathlons where competition_id = v_competition for update;
  if not found then
    raise exception 'no pentathlon to publish' using errcode = 'FT107';
  end if;
  if v_pentathlon.published_at is not null then
    raise exception 'a published pentathlon does not change' using errcode = 'FT103';
  end if;
  if (select count(*) from bonus_questions where competition_id = v_competition) <> 5 then
    raise exception 'five questions' using errcode = 'FT104';
  end if;
  v_lock := pentathlon_lock_at(v_competition);
  if v_lock is null or v_lock <= now()
     or (v_pentathlon.opens_on::timestamp at time zone 'Europe/Paris') >= v_lock then
    raise exception 'the opening must come before the lock, still ahead' using errcode = 'FT106';
  end if;
  update pentathlons set published_at = now() where competition_id = v_competition;
end $$;
revoke execute on function admin_publish_pentathlon(text) from public, anon;
grant execute on function admin_publish_pentathlon(text) to authenticated;
