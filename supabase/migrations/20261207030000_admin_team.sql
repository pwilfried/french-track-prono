-- The admin team (v0.40, #1297): who can open the back-office, and an owner who alone adds or
-- removes an admin. Until now an admin was made from SQL only, with no trace. The owner is an
-- admin who cannot be removed; there is at most one. Adding and removing go through the two
-- functions below, which write a security line in the admin log. A new admin opens the
-- back-office only once their second factor is on (is_admin() asks `aal2`, #1296).
-- Error codes: 42501 not the owner, P0002 no such player or admin, FT071 already an admin,
-- FT072 blocked account, FT073 the owner cannot be removed.

alter table profiles add column is_owner boolean not null default false;
alter table profiles add constraint profiles_owner_is_admin check (not is_owner or is_admin);
create unique index profiles_one_owner on profiles ((true)) where is_owner;

-- Neither flag can be set through the API, by a player or an admin: only from SQL or through the
-- owner's functions (security definer, so they run as their owner, not as `authenticated`).
create or replace function protect_admin_flag() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated')
     and (case when tg_op = 'INSERT' then new.is_admin or new.is_owner
               else new.is_admin is distinct from old.is_admin
                    or new.is_owner is distinct from old.is_owner end) then
    raise exception 'is_admin can only be set from SQL' using errcode = '42501';
  end if;
  return new;
end $$;

-- The first admin becomes the owner (production has a single admin today; docs/SETUP.md says how
-- to name another one from SQL).
update profiles set is_owner = true
where id = (select id from profiles where is_admin order by created_at, id limit 1);

-- True when the signed-in admin (second factor passed) is the owner.
create function private.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin()
     and coalesce((select p.is_owner from profiles p where p.id = auth.uid()), false)
$$;
revoke execute on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

-- The team, for any admin: pseudo, bib, owner or not, last sign-in, second factor on or not.
create function admin_team()
returns table (user_id uuid, pseudo text, bib_number int, bib_color text, is_owner boolean,
               last_sign_in_at timestamptz, second_factor boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the team' using errcode = '42501';
  end if;
  return query
  select p.id, p.pseudo, p.bib_number::int, p.bib_color::text, p.is_owner, u.last_sign_in_at,
         exists (select 1 from auth.mfa_factors f
                 where f.user_id = p.id and f.status = 'verified')
  from profiles p
  left join auth.users u on u.id = p.id
  where p.is_admin
  order by p.is_owner desc, lower(p.pseudo);
end $$;
revoke execute on function admin_team() from public, anon;
grant execute on function admin_team() to authenticated;

-- The owner gives the back-office to a player, by pseudo (the player must have an account).
create function admin_add_admin(p_pseudo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v profiles;
begin
  if not private.is_owner() then
    raise exception 'only the owner adds an admin' using errcode = '42501';
  end if;
  select * into v from profiles
  where lower(pseudo) = lower(btrim(coalesce(p_pseudo, ''))) for update;
  if not found then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  if v.is_admin then
    raise exception 'already an admin' using errcode = 'FT071';
  end if;
  if v.blocked_at is not null then
    raise exception 'blocked account' using errcode = 'FT072';
  end if;
  update profiles set is_admin = true where id = v.id;
  perform private.log_admin_change('add_admin', null,
    jsonb_build_object('user_id', v.id, 'pseudo', v.pseudo),
    jsonb_build_object('is_admin', false), jsonb_build_object('is_admin', true), false);
  return v.id;
end $$;
revoke execute on function admin_add_admin(text) from public, anon;
grant execute on function admin_add_admin(text) to authenticated;

-- The owner takes the back-office back from an admin. The owner cannot be removed.
create function admin_remove_admin(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v profiles;
begin
  if not private.is_owner() then
    raise exception 'only the owner removes an admin' using errcode = '42501';
  end if;
  select * into v from profiles where id = p_user and is_admin for update;
  if not found then
    raise exception 'unknown admin' using errcode = 'P0002';
  end if;
  if v.is_owner then
    raise exception 'the owner cannot be removed' using errcode = 'FT073';
  end if;
  update profiles set is_admin = false where id = v.id;
  perform private.log_admin_change('remove_admin', null,
    jsonb_build_object('user_id', v.id, 'pseudo', v.pseudo),
    jsonb_build_object('is_admin', true), jsonb_build_object('is_admin', false), false);
end $$;
revoke execute on function admin_remove_admin(uuid) from public, anon;
grant execute on function admin_remove_admin(uuid) to authenticated;
