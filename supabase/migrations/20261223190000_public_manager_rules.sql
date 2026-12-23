-- « Comment jouer », Manager tab (#2105): the page is public, but manager_rules is readable by
-- signed-in players only. This function gives a visitor the general rules a league starts from
-- (budget, minimum team, quotas, places and bench, divisor, bonuses) and nothing else: no
-- pricing, no bidding rounds, no competitions, no league and no player.
create function public.public_manager_rules() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'budget', rules -> 'budget',
    'minTeamSize', rules -> 'minTeamSize',
    'quotas', rules -> 'quotas',
    'lineup', rules -> 'lineup',
    'tablesDivisor', rules -> 'tablesDivisor',
    'bonuses', rules -> 'bonuses'
  )
  from manager_rules
$$;
revoke execute on function public.public_manager_rules() from public, anon, authenticated;
grant execute on function public.public_manager_rules() to anon, authenticated;
