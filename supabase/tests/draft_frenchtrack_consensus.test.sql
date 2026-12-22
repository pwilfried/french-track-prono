-- pgTAP (#2161): frenchtrack_season, frenchtrack_challenge and event_consensus show nothing of a
-- draft competition to a player, even with the event id; an admin still reads the draft, and a
-- player still reads a published final. Rolled back at the end.
begin;
select plan(10);

-- A player and an admin; the season of finals played three days ago.
insert into auth.users (id, email) values
  ('d2161000-0000-0000-0000-000000000001', 'dr2161-player@example.test'),
  ('d2161000-0000-0000-0000-000000000003', 'dr2161-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2161000-0000-0000-0000-000000000001', 'Brouillon2161Joueur', now()),
  ('d2161000-0000-0000-0000-000000000003', 'Brouillon2161Admin', now());
update profiles set is_admin = true where id = 'd2161000-0000-0000-0000-000000000003';
select set_config('dr2161.year',
  season_of(((now() - interval '3 days') at time zone 'Europe/Paris')::date)::text, true);

-- A published competition and a draft, each with a scored FrenchTrack challenge and a prediction.
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('d2161000-0000-0000-0000-0000000000c1', 'dr2161-published', 'Brouillon 2161 publiée',
   current_date - 3, current_date - 3, false),
  ('d2161000-0000-0000-0000-0000000000c2', 'dr2161-draft', 'Brouillon 2161',
   current_date - 3, current_date - 3, true);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('d2161000-0000-0000-0000-0000000000e1', 'd2161000-0000-0000-0000-0000000000c1',
   'dr2161-published-final', '100 m', 'F', 'final', now() - interval '3 days',
   now() - interval '3 days 1 hour'),
  ('d2161000-0000-0000-0000-0000000000e2', 'd2161000-0000-0000-0000-0000000000c2',
   'dr2161-draft-final', '200 m', 'F', 'final', now() - interval '3 days',
   now() - interval '3 days 1 hour');
insert into athletes (id, slug, name, country_code, gender) values
  ('d2161000-0000-0000-0000-0000000000a1', 'dr2161-a1', 'Athlète Brouillon Un', 'FRA', 'F'),
  ('d2161000-0000-0000-0000-0000000000a2', 'dr2161-a2', 'Athlète Brouillon Deux', 'GBR', 'F'),
  ('d2161000-0000-0000-0000-0000000000a3', 'dr2161-a3', 'Athlète Brouillon Trois', 'USA', 'F');
insert into entries (event_id, athlete_id)
select e.id, a.id from athletes a, events e
where a.slug like 'dr2161-a%' and e.slug like 'dr2161-%';
insert into frenchtrack_picks (event_id, p1, p2, p3, points)
select e.id, 'd2161000-0000-0000-0000-0000000000a1', 'd2161000-0000-0000-0000-0000000000a2',
       'd2161000-0000-0000-0000-0000000000a3', 10
from events e where e.slug like 'dr2161-%';

alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select 'd2161000-0000-0000-0000-000000000001', e.id, e.competition_id,
       'd2161000-0000-0000-0000-0000000000a1', 'd2161000-0000-0000-0000-0000000000a2',
       'd2161000-0000-0000-0000-0000000000a3'
from events e where e.slug like 'dr2161-%';
alter table predictions enable trigger trg_prediction_lock;
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select 'd2161000-0000-0000-0000-000000000001', e.competition_id, e.id, 'prediction', 12,
       'prediction', '{"reasons": []}'
from events e where e.slug like 'dr2161-%';

-- The player: the draft final is invisible everywhere, the published one is still there.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2161000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from frenchtrack_season(current_setting('dr2161.year')::int)
           where event_id = 'd2161000-0000-0000-0000-0000000000e2'), 0,
  'a player reads no FrenchTrack points of a draft final in the season');
select is((select count(*)::int from frenchtrack_season(current_setting('dr2161.year')::int)
           where event_id = 'd2161000-0000-0000-0000-0000000000e1'), 1,
  'a player still reads the FrenchTrack points of a published final in the season');
select is((select count(*)::int
           from frenchtrack_challenge('d2161000-0000-0000-0000-0000000000e2')), 0,
  'a player reads no FrenchTrack podium of a draft final');
select is((select count(*)::int
           from frenchtrack_challenge('d2161000-0000-0000-0000-0000000000e1')), 1,
  'a player still reads the FrenchTrack podium of a published final');
select is((select count(*)::int
           from event_consensus('d2161000-0000-0000-0000-0000000000e2')), 0,
  'a player reads no podium predicted on a draft final');
select is((select count(*)::int
           from event_consensus('d2161000-0000-0000-0000-0000000000e1')), 1,
  'a player still reads the podiums predicted on a published final');

-- An admin account without its second factor is a player.
select set_config('request.jwt.claims',
  '{"sub":"d2161000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int
           from frenchtrack_challenge('d2161000-0000-0000-0000-0000000000e2')), 0,
  'an admin without the second factor reads no FrenchTrack podium of a draft final');

-- The admin, second factor given, still reads the draft.
select set_config('request.jwt.claims',
  '{"sub":"d2161000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from frenchtrack_season(current_setting('dr2161.year')::int)
           where event_id = 'd2161000-0000-0000-0000-0000000000e2'), 1,
  'an admin reads the FrenchTrack points of a draft final in the season');
select is((select count(*)::int
           from frenchtrack_challenge('d2161000-0000-0000-0000-0000000000e2')), 1,
  'an admin reads the FrenchTrack podium of a draft final');
select is((select count(*)::int
           from event_consensus('d2161000-0000-0000-0000-0000000000e2')), 1,
  'an admin reads the podiums predicted on a draft final');
reset role;

select * from finish();
rollback;
