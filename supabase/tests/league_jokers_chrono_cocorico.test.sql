-- pgTAP: « Chrono » and « Cocorico » (#1248). A chrono needs a plausible mark of the discipline,
-- and goes back to the hand once the points of its event exist without the winner's mark. The
-- cocorico is refused at a national competition and on an event without a French athlete entered.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(15);

insert into auth.users (id, email) values
  ('eeee1248-0000-0000-0000-000000000001', 'anna@example.test'),
  ('eeee1248-0000-0000-0000-000000000002', 'bob@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('eeee1248-0000-0000-0000-000000000001', 'Anna', now()),
  ('eeee1248-0000-0000-0000-000000000002', 'Bob', now());

-- Fictional athletes: one French, three not.
insert into athletes (id, slug, name, country_code, gender) values
  ('eeee1248-0000-0000-0000-0000000000b1', 'test-chrono-fra', 'Demo Coq', 'FRA', 'F'),
  ('eeee1248-0000-0000-0000-0000000000b2', 'test-chrono-usa', 'Demo Eagle', 'USA', 'F'),
  ('eeee1248-0000-0000-0000-0000000000b3', 'test-chrono-jam', 'Demo Bolt', 'JAM', 'F'),
  ('eeee1248-0000-0000-0000-0000000000b4', 'test-chrono-ken', 'Demo Lion', 'KEN', 'F');

-- An international competition of its own: e1 a 100 m with the French athlete, e2 a 100 m
-- without, e3 a long jump with the French athlete.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('eeee1248-0000-0000-0000-0000000000c1', 'test-chrono', 'Test Chrono', current_date, current_date + 1);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('eeee1248-0000-0000-0000-0000000000e1', 'eeee1248-0000-0000-0000-0000000000c1', 'test-chrono-1',
   '100 m', 'F', now() + interval '1 day', now() + interval '1 hour'),
  ('eeee1248-0000-0000-0000-0000000000e2', 'eeee1248-0000-0000-0000-0000000000c1', 'test-chrono-2',
   '100 m', 'F', now() + interval '1 day', now() + interval '1 hour'),
  ('eeee1248-0000-0000-0000-0000000000e3', 'eeee1248-0000-0000-0000-0000000000c1', 'test-chrono-3',
   'Saut en longueur', 'F', now() + interval '1 day', now() + interval '1 hour');
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a
where e.slug in ('test-chrono-1', 'test-chrono-3') and a.slug like 'test-chrono-%'
union all
select e.id, a.id from events e, athletes a
where e.slug = 'test-chrono-2' and a.slug like 'test-chrono-%' and a.country_code <> 'FRA';
insert into predictions (user_id, event_id, p1, p2, p3)
select 'eeee1248-0000-0000-0000-000000000001', e.id, a[1], a[2], a[3]
from events e,
     lateral (select array_agg(athlete_id order by athlete_id) a from entries where event_id = e.id) x
where e.slug like 'test-chrono-%';

-- A league of Anna and Bob counting the competition, Anna's predictions added to it.
insert into leagues (id, name, owner_id) values
  ('eeee1248-0000-0000-0000-0000000000a1', 'Amis', 'eeee1248-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id)
select 'eeee1248-0000-0000-0000-0000000000a1', u
from unnest(array['eeee1248-0000-0000-0000-000000000001',
                  'eeee1248-0000-0000-0000-000000000002']::uuid[]) u;
insert into league_competitions (league_id, competition_id) values
  ('eeee1248-0000-0000-0000-0000000000a1', 'eeee1248-0000-0000-0000-0000000000c1');
insert into league_predictions (league_id, user_id, event_id)
select 'eeee1248-0000-0000-0000-0000000000a1', p.user_id, p.event_id
from predictions p join events e on e.id = p.event_id
where e.slug like 'test-chrono-%';

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function plays(p_event text, p_kind text, p_mark numeric default null) returns void
language sql as $$
  select play_league_joker('eeee1248-0000-0000-0000-0000000000a1',
                           ('eeee1248-0000-0000-0000-0000000000' || p_event)::uuid, p_kind, null,
                           p_mark)
$$;
create function chrono_of(p_event text) returns table (mark numeric, missed boolean)
language sql as $$
  select mark, missed from league_joker_plays_of('eeee1248-0000-0000-0000-0000000000a1')
  where kind = 'chrono' and event_id = ('eeee1248-0000-0000-0000-0000000000' || p_event)::uuid
$$;
grant execute on function act_as(text), plays(text, text, numeric), chrono_of(text) to authenticated;

select ok((select count(*) = 2 from league_jokers
           where league_id = 'eeee1248-0000-0000-0000-0000000000a1' and kind in ('chrono', 'cocorico')),
          'a new league receives the chrono and the cocorico');

set local role authenticated;
select act_as('eeee1248-0000-0000-0000-000000000001');

-- Chrono: a plausible mark of the discipline, on the chrono only.
select throws_ok($$select plays('e1', 'chrono')$$, 'FT055', null, 'a chrono needs a mark');
select throws_ok($$select plays('e1', 'chrono', 0.5)$$, 'FT055', null,
                 'a mark implausible for a 100 m is refused');
select throws_ok($$select plays('e3', 'chrono', 812)$$, 'FT055', null,
                 'a mark implausible for a long jump is refused');
select throws_ok($$select plays('e1', 'double', 10.85)$$, 'FT055', null,
                 'only a chrono has a mark');
select lives_ok($$select plays('e1', 'chrono', 10.85)$$, 'Anna puts a chrono down on the 100 m');
select is((select mark from chrono_of('e1')), 10.85::numeric, 'the mark is kept with the play');
select throws_ok($$select plays('e3', 'chrono', 7.1)$$, 'FT045', null,
                 'the chrono is played once in the league');

-- Cocorico: greyed without a French athlete entered, and at a national competition.
select throws_ok($$select plays('e2', 'cocorico')$$, 'FT056', null,
                 'the cocorico is refused without a French athlete entered');
reset role;
update competitions set scope = 'france' where id = 'eeee1248-0000-0000-0000-0000000000c1';
set local role authenticated;
select throws_ok($$select plays('e3', 'cocorico')$$, 'FT056', null,
                 'the cocorico is refused at a national competition');
reset role;
update competitions set scope = 'international' where id = 'eeee1248-0000-0000-0000-0000000000c1';
set local role authenticated;
select lives_ok($$select plays('e3', 'cocorico')$$, 'the cocorico is played with a French athlete entered');

-- e1 is over and scored, without the winner's mark: the chrono goes back to the hand.
reset role;
update events set lock_at = now() - interval '1 minute', starts_at = now()
where id = 'eeee1248-0000-0000-0000-0000000000e1';
insert into results (event_id, athlete_id, rank, mark)
select 'eeee1248-0000-0000-0000-0000000000e1', id, row_number() over (order by id), null
from athletes where slug like 'test-chrono-%';
set local role authenticated;
select is((select missed from chrono_of('e1')), false, 'no chrono goes back before the points');
reset role;
insert into score_events (user_id, competition_id, event_id, source, points, reason)
values ('eeee1248-0000-0000-0000-000000000001', 'eeee1248-0000-0000-0000-0000000000c1',
        'eeee1248-0000-0000-0000-0000000000e1', 'prediction', 6, 'test');
set local role authenticated;
select is((select missed from chrono_of('e1')), true,
          'a chrono goes back to the hand without the winner''s mark');
select lives_ok($$select plays('e2', 'chrono', 10.9)$$, 'the chrono given back is played again');

-- With the winner's mark, the chrono is spent.
reset role;
update results set mark = '10.80'
where event_id = 'eeee1248-0000-0000-0000-0000000000e1' and rank = 1;
set local role authenticated;
select is((select missed from chrono_of('e1')), false, 'a chrono with the winner''s mark stays');

select * from finish();
rollback;
