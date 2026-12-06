-- #1341 (v0.39): the player accepts the terms of use and the privacy policy, and the database keeps
-- the proof: who accepted which version of which text, and when (GDPR: the consent can be shown).
-- Rules of the owner (30 Nov. 2026), same as src/domain/consent.ts:
-- - one row per text and version accepted; a new version adds a row, the old ones stay;
-- - add only: the player neither changes nor deletes a row, even through the API; the date is the
--   database's own, never the client's;
-- - the player reads their own rows, the admins read all of them;
-- - the rows go with the account (on delete cascade from auth.users, see delete_my_account).
-- Error codes: 42501 not signed in, 22023 unknown text or version not a day (YYYY-MM-DD).

create table consents (
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('terms', 'privacy')),
  version     text not null check (version ~ '^\d{4}-\d{2}-\d{2}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, kind, version)
);

alter table consents enable row level security;
create policy own_or_admin_read on consents for select to authenticated
  using (user_id = auth.uid() or is_admin());
-- Written only by accept_legal_texts below: no insert, update or delete through the API.
revoke insert, update, delete, truncate on consents from anon, authenticated;
grant select on consents to authenticated;

-- The signed-in player accepts these versions of these texts, now. Accepting a version again keeps
-- the first date. Security definer: it writes past row level security, always for auth.uid().
create function accept_legal_texts(p_kinds text[], p_versions text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if coalesce(array_length(p_kinds, 1), 0) <> coalesce(array_length(p_versions, 1), 0)
     or exists (
       select 1 from unnest(p_kinds, p_versions) as t(kind, version)
       where kind is null or kind not in ('terms', 'privacy')
          or version is null or version !~ '^\d{4}-\d{2}-\d{2}$'
     ) then
    raise exception 'unknown text or version' using errcode = '22023';
  end if;
  insert into consents (user_id, kind, version)
  select v_me, kind, version from unnest(p_kinds, p_versions) as t(kind, version)
  on conflict do nothing;
end $$;

revoke execute on function accept_legal_texts(text[], text[]) from public, anon;
grant execute on function accept_legal_texts(text[], text[]) to authenticated;
