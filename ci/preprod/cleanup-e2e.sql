-- What a run of the end-to-end tests leaves in pre-production (#695), deleted at the end of each
-- run, failed or not (e2e/teardown.ts, then preprod-e2e.yml again), and at the start of each run
-- on pre-production, should an earlier one have stopped before its teardown (e2e/fresh-start.ts,
-- #1361). The demo set and
-- the public seed never use these names. Locally and in the CI of each PR, the teardown then
-- checks that nothing the run made is left (e2e/leftovers.ts, #947): a name a test starts using
-- goes here too.
-- One request: a statement that fails undoes them all, so each one only deletes what nothing
-- else still needs.

-- Clubs typed by test accounts (« Les Foulées … » at sign-up), before the accounts go and leave
-- them without author, and the clubs the club tests make (#947).
delete from clubs
where created_by in (select id from auth.users
                     where email like 'e2e-%@example.test' or email like 'moved-e2e-%@example.test')
   or name ~ '^(Club Zeta e2e-clubs-[0-9]+|Foulees Zclub [0-9]+|Foulées du Val [0-9]+|AC Zmerge[0-9]+|Athletic Club de Zmerge[0-9]+|Foulees Notice [0-9]+)$';

-- Test accounts (e-mails e2e-…@example.test, or moved-e2e-… after an e-mail change): their
-- profile, leagues, Manager leagues (« Sprinteurs <n> »…), predictions and points go with them
-- (on delete cascade), so they leave every ranking too.
-- The player of a speed measurement in progress stays (#2528): it lasts up to 4 hours.
delete from auth.users
where (email like 'e2e-%@example.test' or email like 'moved-e2e-%@example.test')
  and not (email like 'e2e-perf-%' and created_at > now() - interval '5 hours');

-- « E2E … » leagues, should one outlive its owner's account.
delete from leagues where name like 'E2E %' or name = 'Ligue E2E';

-- Competitions made by the tests (test-…, e2e-…): their events, entries and results go with them.
delete from competitions where slug like 'test-%' or slug like 'e2e-%';

-- Competitions made by the Manager, feed and result-sheet tests (#788, #947), left behind when a
-- test fails before its own cleanup: a prefix, then the run's number (mduel-1-123456,
-- align-bare-123456 « Meeting Vide … », feed-123456…, « Meeting Joker 1 … » mjoker-1-123456,
-- « Meeting Verrou … » early-123456, chain-123456, #1435). Any other competition a run makes goes
-- at its teardown whatever its name (e2e/leftovers.ts, #1435).
delete from competitions
where slug ~ '^(align|align-bare|chain|early|feed|mduel|mend|mchamp|mhome|mjoker|mpts|sheet|paste|manager|manager-soon)-([0-9]+-)?[0-9]+$';

-- Athletes made by the tests (#947, #2400). Their slug starts with « e2e- », or with « inventee- »
-- when the back-office makes it from a name that cannot hold a digit (« Inventée … »): the end of
-- each local and CI run fails on any other one (e2e/test-athletes.ts). The other patterns are the
-- slugs of before #2400, still in pre-production (three digits or more: « -2 » is a real namesake).
-- Never the demo set (demo-…) nor a real athlete.
create temp table e2e_athletes on commit drop as
select id from athletes
where slug like 'e2e-%' or slug like 'inventee-%'
   or slug ~ '-e2e(-|$)'
   or slug ~ '^(align|chain|cloture|collee|early|enchere|equipe|evening|feed|fil-manager|final|fini-athlete|gm|lanceuse-catalogue|mduel|mend|mjoker|mpts|my-predictions|paste|photo|result|sheet)-([a-z0-9]+-)*[0-9]{3,}$'
   or slug ~ '^enchere-(reserve|suspendu)-[a-z0-9]+$'
   or slug like 'creee-zzinventee%';

-- A prediction keeps its athletes from being deleted: those of the invented players (demo set,
-- history, on example.test or players.example, #2894) that name a test athlete go first, with their points (#2400).
with gone as (
  delete from predictions p
  using auth.users u
  where u.id = p.user_id and (u.email like '%@example.test' or u.email like '%@players.example')
    and exists (select 1 from e2e_athletes t where t.id in (p.p1, p.p2, p.p3))
  returning p.user_id, p.event_id
)
delete from score_events s
using gone g
where s.user_id = g.user_id and s.event_id = g.event_id and s.source = 'prediction';

-- An athlete that someone else's prediction, or a national team, still names stays: deleting it
-- would undo the whole clean-up.
delete from athletes a
using e2e_athletes t
where a.id = t.id
  and not exists (select 1 from predictions p where a.id in (p.p1, p.p2, p.p3))
  and not exists (select 1 from national_team_picks n where n.athlete_id = a.id)
  and not exists (select 1 from national_team_selected n where n.athlete_id = a.id)
  and not exists (select 1 from national_team_selections n where n.absent_id = a.id);

-- Disciplines made by the admin test (#947), once nothing uses them any more.
delete from disciplines d
where d.name ~ '^Mile E2E [0-9]+$'
  and not exists (select 1 from events e where e.discipline = d.name)
  and not exists (select 1 from athlete_disciplines a where a.discipline = d.name)
  and not exists (select 1 from athlete_records r where r.discipline = d.name);

-- Polls, episodes and fun facts of the community and fun-fact tests (#673, #947).
delete from polls where question like 'E2E %';
delete from announcements where title like 'E2E %';
delete from fun_facts where title like 'Fait E2E %';
