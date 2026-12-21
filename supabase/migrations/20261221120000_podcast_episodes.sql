-- #1329: a ready-made announcement for each new podcast episode. A scheduled task (scripts/
-- podcast-feed.mjs, service_role key) reads the one RSS feed an admin set and stores the new
-- episodes here as proposals; the admin publishes them (or not) from the announcements screen.
--   Feed   one https address, set by an admin; the task reads nothing else.
--   Rows   the content of the feed is untrusted: the checks below bound it again (the app already
--          cleans it to plain text, src/domain/podcast.ts). An episode is never tied to a race.
--   Rights admins read and settle; only the service_role inserts; nobody deletes (an episode once
--          proposed never comes back, even dismissed: its guid stays).

-- One row. Every update says "where id": pg_safeupdate refuses an update without a where clause.
create table podcast_settings (
  id       boolean primary key default true check (id),
  feed_url text check (feed_url is null
    or (char_length(feed_url) <= 300 and feed_url ~ '^https://[^[:space:]@]+$'))
);
insert into podcast_settings default values;
alter table podcast_settings enable row level security;
revoke all on podcast_settings from public, anon, authenticated;
grant select, update (feed_url) on podcast_settings to authenticated;
grant select on podcast_settings to service_role;
create policy podcast_settings_admin_read on podcast_settings for select to authenticated
  using (is_admin());
create policy podcast_settings_admin_update on podcast_settings for update to authenticated
  using (is_admin()) with check (is_admin());

create table podcast_episodes (
  id           uuid primary key default gen_random_uuid(),
  guid         text not null unique check (char_length(guid) between 1 and 200),
  title        text not null check (char_length(title) between 1 and 60),
  subtitle     text check (char_length(subtitle) <= 120),
  link         text not null check (char_length(link) <= 300 and link ~ '^https://[^[:space:]]+$'),
  published_at timestamptz not null,
  status       text not null default 'pending' check (status in ('pending', 'published', 'dismissed')),
  created_at   timestamptz not null default now()
);
create index podcast_episodes_pending_idx on podcast_episodes (published_at desc)
  where status = 'pending';

alter table podcast_episodes enable row level security;
revoke all on podcast_episodes from public, anon, authenticated;
grant select, update (status) on podcast_episodes to authenticated;
grant select, insert on podcast_episodes to service_role;
create policy podcast_episodes_admin_read on podcast_episodes for select to authenticated
  using (is_admin());
create policy podcast_episodes_admin_settle on podcast_episodes for update to authenticated
  using (is_admin() and status = 'pending') with check (is_admin() and status <> 'pending');
