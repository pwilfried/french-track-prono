-- #1307: the Manager scores are computed by every results sheet (#665). The admin sees, for each
-- competition, the last computation (when, how many teams) and how many results were sent after
-- it (a results sheet whose computation failed): « À jour », or « Recalculer ».
-- Read from manager_scores (computed_at, one row per team) and the admin log (`set_performances`
-- of the competition's events). Admin only: the scores of the leagues stay private.
-- Error codes: 42501 not an admin.

create function admin_manager_score_runs()
returns table (competition_slug text, competition_name text, computed_at timestamptz,
               teams int, results_after int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the Manager computations' using errcode = '42501';
  end if;
  return query
    with runs as (
      select s.competition_id, max(s.computed_at) as at, count(*)::int as teams
      from manager_scores s
      group by s.competition_id
    )
    select c.slug, c.name, r.at, r.teams,
           (select count(distinct a.event_id)::int
            from admin_actions a
            join events e on e.id = a.event_id
            where a.action = 'set_performances' and e.competition_id = c.id and a.at > r.at)
    from runs r
    join competitions c on c.id = r.competition_id
    order by r.at desc, c.slug;
end $$;
revoke execute on function admin_manager_score_runs() from public, anon;
grant execute on function admin_manager_score_runs() to authenticated;
