-- #1357 (security audit of 30 Nov., pentest of 12 Dec.): is_blocked() was in public, so anyone,
-- even without an account, could ask /rest/v1/rpc/is_blocked whether a player is blocked by the
-- moderation. It moves to private, which the API does not expose (supabase/config.toml, schemas).
--
-- Same function (same oid): the row level security policies that call it (score_events,
-- profiles, league_members, moment_reactions) follow it on their own. They are evaluated with the
-- reader's rights, so anon and authenticated keep the execution right: a stored policy calls the
-- function by its oid, without the usage right on the schema, which anon does not have. A visitor
-- or a player can no longer call it by name: not through the API, which only serves public.
alter function public.is_blocked(uuid) set schema private;
revoke execute on function private.is_blocked(uuid) from public;
grant execute on function private.is_blocked(uuid) to anon, authenticated;

-- The functions that call it by name (rankings of a league, moments, trophies, FrenchTrack
-- challenge, season, leaving a league, the trigger refusing a blocked player…) resolve it through
-- their search_path (public) when they run: each one now names private.is_blocked. Rewritten from
-- their current definition, so nothing else changes; supabase/tests/private_is_blocked.test.sql
-- checks that no function calls it without its schema any more.
do $$
declare
  f oid;
  v_def text;
begin
  for f in
    select p.oid
    from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.prokind = 'f'
      and p.prosrc ~ '(^|[^.[:alnum:]_])is_blocked\s*\('
  loop
    v_def := regexp_replace(pg_get_functiondef(f),
                            '(^|[^.[:alnum:]_])is_blocked(\s*\()', '\1private.is_blocked\2', 'g');
    execute v_def;
  end loop;
end $$;
