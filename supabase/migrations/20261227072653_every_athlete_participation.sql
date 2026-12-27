-- #2653: the back-office prices the whole catalogue at once. admin_athlete_participation(null)
-- answers one row per athlete and season (about 10,000), which the API cuts every 1,000 rows, and
-- each page computed the participation of everyone again. Here it is one value, computed once.
-- Error codes: 42501 not an admin (raised by admin_athlete_participation, which holds the rule).
create function admin_every_athlete_participation() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) from admin_athlete_participation(null) p
$$;
revoke execute on function admin_every_athlete_participation() from public, anon;
grant execute on function admin_every_athlete_participation() to authenticated;
