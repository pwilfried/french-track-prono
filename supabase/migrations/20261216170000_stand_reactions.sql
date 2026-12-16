-- v0.53 (#1728): the reactions become six athletics moments of the stand (« La tribune »),
-- stored as codes, on a revealed prediction (`reactions`) and under a moment of a league's feed
-- (`moment_reactions`, kind « emoji », its name before). Same list as REACTIONS in
-- src/domain/reveal.ts; src/app/messages.fr.ts writes the names, src/components/game draws them.
-- Every reaction already given is converted one by one, nothing is lost:
--   reactions        🔥 → record, 😂 → hurdle_down, 😮 → photo_finish, 👏 → clap,
--                    🤡 → false_start, 🎯 → on_the_line
--   moment_reactions fire → record, clap → clap, wow → photo_finish, laugh → hurdle_down
-- The preset messages do not change. A code out of the list is refused (23514).

-- The counts before, by new code, to check them after.
create temp table stand_reactions_before as
select 'reveal' as source,
       case emoji when '🔥' then 'record' when '😂' then 'hurdle_down'
                  when '😮' then 'photo_finish' when '👏' then 'clap'
                  when '🤡' then 'false_start' when '🎯' then 'on_the_line' end as code,
       count(*) as n
from reactions group by 2
union all
select 'moment',
       case code when 'fire' then 'record' when 'clap' then 'clap'
                 when 'wow' then 'photo_finish' when 'laugh' then 'hurdle_down' end,
       count(*)
from moment_reactions where kind = 'emoji' group by 2;

-- The old checks go first: the new codes are out of them.
do $$
declare v_name text;
begin
  for v_name in
    select conname from pg_constraint
    where conrelid = 'reactions'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%emoji%'
  loop
    execute format('alter table reactions drop constraint %I', v_name);
  end loop;
  for v_name in
    select conname from pg_constraint
    where conrelid = 'moment_reactions'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%well_played%'
  loop
    execute format('alter table moment_reactions drop constraint %I', v_name);
  end loop;
end $$;

-- An unknown value becomes null and the not null of the column stops the migration: nothing is
-- dropped silently. The mapping is one to one, so the unique index of a moment holds.
update reactions set emoji = case emoji
  when '🔥' then 'record' when '😂' then 'hurdle_down' when '😮' then 'photo_finish'
  when '👏' then 'clap' when '🤡' then 'false_start' when '🎯' then 'on_the_line' end;
update moment_reactions set code = case code
  when 'fire' then 'record' when 'clap' then 'clap' when 'wow' then 'photo_finish'
  when 'laugh' then 'hurdle_down' end
where kind = 'emoji';

alter table reactions add constraint reactions_emoji_check
  check (emoji in ('clap', 'false_start', 'photo_finish', 'record', 'hurdle_down', 'on_the_line'));
alter table moment_reactions add constraint moment_reactions_code_check
  check ((kind = 'emoji'
          and code in ('clap', 'false_start', 'photo_finish', 'record', 'hurdle_down',
                       'on_the_line'))
      or (kind = 'message'
          and code in ('well_played', 'what_flair', 'rematch', 'bad_luck', 'catching_up')));

-- Same counts after, code by code.
create temp table stand_reactions_after as
select 'reveal' as source, emoji as code, count(*) as n from reactions group by 2
union all
select 'moment', code, count(*) from moment_reactions where kind = 'emoji' group by 2;

do $$
begin
  if exists ((select * from stand_reactions_before except select * from stand_reactions_after)
             union all
             (select * from stand_reactions_after except select * from stand_reactions_before)) then
    raise exception 'the reactions do not count the same after the conversion';
  end if;
end $$;

drop table stand_reactions_before, stand_reactions_after;
