-- #1309: a competition is scored with the scale in force at its first lock. Every value saved is
-- kept, and competition_scale() tells the scale of one competition: for each rule, the last value
-- saved before its first lock. A change made during a competition waits for the next one; before
-- the first lock, it counts at once. « Corriger une erreur » (admin_correct_scale) is the exception:
-- it changes the scale of the competition under way too, with a reason and an announcement; the app
-- then computes its points again. The same rule in the app: src/domain/scale.ts.
-- scoring_rules stays the current scale. A value settled per competition later on (jokers,
-- tolerances) only needs its versions here, under its own key.
-- Error codes: 42501 not an admin, 22023 invalid value, reason or announcement, FT007 unknown rule,
-- P0002 unknown competition, FT126 the competition is not under way.

create table scale_versions (
  -- The order of the saves: a rule is changed under a lock on its row, so the last id is the last
  -- value.
  id       bigint generated always as identity primary key,
  key      text not null,
  value    numeric not null,
  saved_at timestamptz not null default clock_timestamp(),
  -- « Corriger une erreur »: the competition it corrects, the only one it counts for.
  corrects uuid references competitions(id) on delete cascade
);
create index on scale_versions (key, id);
create index on scale_versions (corrects) where corrects is not null;

-- Read through competition_scale() only, written by the trigger and the function below.
alter table scale_versions enable row level security;
revoke all on scale_versions from anon, authenticated;

-- The competitions so far keep the scale of today, the one their points would be computed with.
insert into scale_versions (key, value, saved_at)
select key, value, '-infinity' from scoring_rules order by key;

create function private.keep_scale_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.value is distinct from old.value then
    insert into scale_versions (key, value) values (new.key, new.value);
  end if;
  return null;
end $$;
revoke execute on function private.keep_scale_version() from public, anon, authenticated;
create trigger keep_scale_version after insert or update of value on scoring_rules
  for each row execute function private.keep_scale_version();

-- The scale a competition is scored with. Public, like the current one (/regles). A competition
-- without an event has the current scale; a rule created after the first lock, its first value.
create function competition_scale(p_competition text)
returns table (key text, value numeric)
language sql stable security definer set search_path = public as $$
  select distinct on (v.key) v.key, v.value
  from competitions c
  cross join lateral (
    select coalesce(min(e.lock_at), 'infinity') as at from events e where e.competition_id = c.id
  ) first_lock
  join scale_versions v on v.corrects is null or v.corrects = c.id
  where c.slug = p_competition
  -- A correction first, the latest; then the latest saved in time; then the first saved too late.
  order by v.key, v.corrects is null,
           case when v.corrects is null and v.saved_at >= first_lock.at then v.id else -v.id end
$$;
revoke execute on function competition_scale(text) from public, anon;
grant execute on function competition_scale(text) to anon, authenticated;

-- Writes one value of the current scale and returns the one before. 0 switches a bonus off (#1310);
-- the flair threshold is a share: at most 1.
create function private.write_scoring_rule(p_key text, p_value numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_before numeric;
begin
  if p_value is null or p_value < 0 or p_value in ('NaN', 'Infinity')
     or (p_key = 'flair_threshold' and p_value > 1) then
    raise exception 'invalid value' using errcode = '22023';
  end if;
  select value into v_before from scoring_rules where key = p_key for update;
  if not found then
    raise exception 'unknown rule' using errcode = 'FT007';
  end if;
  update scoring_rules set value = p_value where key = p_key;
  return v_before;
end $$;
revoke execute on function private.write_scoring_rule(text, numeric)
  from public, anon, authenticated;

-- As in 20261206230000_immutable_admin_log.sql, with the value 0 allowed.
create or replace function admin_set_scoring_rule(p_key text, p_value numeric) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before numeric;
begin
  if not is_admin() then
    raise exception 'only an admin can change the scale' using errcode = '42501';
  end if;
  v_before := private.write_scoring_rule(p_key, p_value);
  perform private.log_admin_change('set_rule', null,
    jsonb_build_object('rule', p_key, 'value', p_value),
    jsonb_build_object(p_key, v_before), jsonb_build_object(p_key, p_value), true);
end $$;

-- The players are told of a correction.
alter table announcements drop constraint announcements_kind_check;
alter table announcements add constraint announcements_kind_check
  check (kind in ('episode', 'competition_open', 'schedule', 'scale'));

-- « Corriger une erreur »: p_rules ({"exact_slot": 4}) become the values of the competition under
-- way (its first lock past, not over) and of the ones to come. Everything or nothing: the values,
-- the line of the history with its reason, the announcement. Not reversible: players were told.
create function admin_correct_scale(p_competition text, p_rules jsonb, p_reason text,
                                    p_title text, p_subtitle text, p_notify boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition competitions;
  v_before jsonb;
  v_reason text := nullif(btrim(p_reason), '');
  v_rule record;
begin
  if not is_admin() then
    raise exception 'only an admin can correct the scale' using errcode = '42501';
  end if;
  if v_reason is null or length(v_reason) > 200
     or jsonb_typeof(p_rules) is distinct from 'object' or p_rules = '{}'
     or exists (select 1 from jsonb_each(p_rules) r where jsonb_typeof(r.value) <> 'number') then
    raise exception 'invalid correction' using errcode = '22023';
  end if;
  select * into v_competition from competitions where slug = p_competition;
  if not found then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  if v_competition.ends_on < (now() at time zone 'Europe/Paris')::date
     or not exists (select 1 from events
                    where competition_id = v_competition.id and lock_at <= now()) then
    raise exception 'the competition is not under way' using errcode = 'FT126';
  end if;
  select jsonb_object_agg(s.key, s.value) into v_before
  from competition_scale(p_competition) s where p_rules ? s.key;
  for v_rule in select r.key, r.value::numeric as value from jsonb_each_text(p_rules) r order by r.key
  loop
    perform private.write_scoring_rule(v_rule.key, v_rule.value);
    insert into scale_versions (key, value, corrects)
    values (v_rule.key, v_rule.value, v_competition.id);
  end loop;
  perform private.log_admin_change('set_rule', null,
    jsonb_build_object('competition', p_competition, 'rules', p_rules),
    v_before, p_rules, false, v_reason);
  perform admin_publish_announcement('scale', p_title, p_subtitle, '/regles', p_notify);
end $$;
revoke execute on function admin_correct_scale(text, jsonb, text, text, text, boolean)
  from public, anon;
grant execute on function admin_correct_scale(text, jsonb, text, text, text, boolean)
  to authenticated;
