-- #1296 (v0.40): the back-office asks for a second factor. A stolen password or e-mail link of an
-- admin no longer opens it: is_admin() is true only for a session that passed the authenticator
-- app (TOTP, Supabase Auth MFA), i.e. whose verified JWT says `aal` = 'aal2'. Every admin policy
-- and function goes through is_admin(), so a direct call to the API cannot skip the page
-- (src/app/admin/guard.ts asks the same). The server's service_role key stays admin, as before.
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select (coalesce((select p.is_admin from profiles p where p.id = auth.uid()), false)
          and coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
      or coalesce(auth.jwt() ->> 'role', '') = 'service_role'
$$;
