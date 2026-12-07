-- pgTAP: « Prévenir les joueurs » (#1216). An announcement or a poll published with the box
-- ticked is told once to each player with a device who kept « FrenchTrack » on; nothing without
-- the box, nothing for a player who switched the family off, and the admin reads every poll.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(8);

insert into auth.users (id, email) values
  ('eeee1216-0000-0000-0000-000000000001', 'anna@example.test'),
  ('eeee1216-0000-0000-0000-000000000002', 'bob@example.test'),
  ('eeee1216-0000-0000-0000-000000000003', 'cleo@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('eeee1216-0000-0000-0000-000000000001', 'Anna', now(), false),
  ('eeee1216-0000-0000-0000-000000000002', 'Bob', now(), false),
  ('eeee1216-0000-0000-0000-000000000003', 'Cleo', now(), true);
-- Anna and Bob have a device, never quiet; Bob switched « FrenchTrack » off.
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/notify-anna', 'eeee1216-0000-0000-0000-000000000001', 'k', 'a'),
  ('https://push.example.test/notify-bob', 'eeee1216-0000-0000-0000-000000000002', 'k', 'a');
insert into reminder_settings (user_id, quiet_from, quiet_to, frenchtrack) values
  ('eeee1216-0000-0000-0000-000000000001', 0, 0, true),
  ('eeee1216-0000-0000-0000-000000000002', 0, 0, false);

create function pg_temp.told(p_user text) returns int language sql as $$
  select count(*)::int from private.reminder_due()
  where user_id = p_user::uuid and kind = 'community'
$$;

-- Without the box: nothing.
insert into announcements (id, kind, title, link)
values ('eeee1216-0000-0000-0000-0000000000a1', 'schedule', 'Sans prévenir', '/communaute');
select is(pg_temp.told('eeee1216-0000-0000-0000-000000000001'), 0, 'nothing without the box');

-- With the box: Anna is told, with the title and the link to /communaute; Bob is not.
insert into announcements (id, kind, title, link, notify)
values ('eeee1216-0000-0000-0000-0000000000a2', 'schedule', 'Nouveau programme', '/communaute', true);
select is(pg_temp.told('eeee1216-0000-0000-0000-000000000001'), 1, 'a player with the family on is told');
select is((select payload ->> 'title' from private.reminder_due()
           where user_id = 'eeee1216-0000-0000-0000-000000000001' and kind = 'community'),
          'Nouveau programme', 'with the title of the announcement');
select is((select payload ->> 'link' from private.reminder_due()
           where user_id = 'eeee1216-0000-0000-0000-000000000001' and kind = 'community'),
          '/communaute', 'with a link to the community page');
select is(pg_temp.told('eeee1216-0000-0000-0000-000000000002'), 0,
          'nothing for a player who switched the family off');

-- Once sent, never again, even when the cron runs again.
select private.reminder_mark_sent((
  select jsonb_agg(jsonb_build_object('user_id', user_id, 'kind', kind, 'evening', evening, 'ref', ref))
  from private.reminder_due() where kind = 'community'));
select is(pg_temp.told('eeee1216-0000-0000-0000-000000000001'), 0, 'one notification per announcement');

-- A poll with the box is a second piece of news; an old announcement is left alone.
insert into polls (id, question, options, closes_at, notify)
values ('eeee1216-0000-0000-0000-0000000000b1', 'Qui gagne ?', array['A', 'B'],
        now() + interval '1 day', true);
insert into announcements (kind, title, link, notify, published_at)
values ('schedule', 'Ancienne', '/communaute', true, now() - interval '3 days');
select is(pg_temp.told('eeee1216-0000-0000-0000-000000000001'), 1, 'a poll is told once, an old one never');

-- The admin reads the votes of every poll; a player may not.
select set_config('request.jwt.claims',
  '{"sub":"eeee1216-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select is((select count(*)::int from admin_polls(10) where id = 'eeee1216-0000-0000-0000-0000000000b1'), 1,
          'the admin reads the poll and its votes');

select * from finish();
rollback;
