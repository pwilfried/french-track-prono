-- A player counts at most one view and one click per announcement (#2115). Before, every call to
-- record_announcement_view / record_announcement_click added 1: a player calling them in a loop
-- could push the views or the open rate of the back office to any value (break check v0.59).
-- announcement_counted keeps who already counted, nothing else (no date, no device). No policy
-- and no grant: only these two functions read or write it, so nobody, the admin included, can see
-- who saw what through the API. The rows go with the announcement or the account.

create table announcement_counted (
  announcement_id uuid not null references announcements(id) on delete cascade,
  user_id         uuid not null references profiles(id) on delete cascade,
  kind            text not null check (kind in ('view', 'click')),
  primary key (announcement_id, user_id, kind)
);
alter table announcement_counted enable row level security;
revoke all on announcement_counted from public, anon, authenticated;
create index announcement_counted_user_idx on announcement_counted (user_id);

create or replace function record_announcement_view(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from announcements
                 where id = p_id and published_at <= now()
                   and (remove_at is null or remove_at > now())) then
    return;
  end if;
  insert into announcement_counted (announcement_id, user_id, kind)
  values (p_id, auth.uid(), 'view') on conflict do nothing;
  if found then
    update announcements set views = views + 1 where id = p_id;
  end if;
end $$;

create or replace function record_announcement_click(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from announcements
                 where id = p_id and published_at <= now()
                   and (remove_at is null or remove_at > now())) then
    return;
  end if;
  insert into announcement_counted (announcement_id, user_id, kind)
  values (p_id, auth.uid(), 'click') on conflict do nothing;
  if found then
    update announcements set clicks = clicks + 1 where id = p_id;
  end if;
end $$;

revoke execute on function record_announcement_view(uuid) from public, anon;
revoke execute on function record_announcement_click(uuid) from public, anon;
grant execute on function record_announcement_view(uuid) to authenticated;
grant execute on function record_announcement_click(uuid) to authenticated;
