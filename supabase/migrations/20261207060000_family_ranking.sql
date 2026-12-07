-- Ranking by family of the band (#1342): the disciplines a player practises stay private, unless
-- they agree to appear in the ranking of their families. Off by default. The other players never
-- read player_details: two functions give only the ids of the players who agreed, and how many
-- they are per family; never the sex nor the disciplines themselves.

alter table player_details add column family_ranking boolean not null default false;

-- The animal of the band of a discipline family (src/domain/band.ts); null for relays.
create function band_animal(p_family text) returns text
language sql immutable set search_path = public as $$
  select case p_family
    when 'sprint' then 'guepard'
    when 'hurdles' then 'impala'
    when 'middle' then 'lievre'
    when 'long' then 'lievre'
    when 'horizontal_jumps' then 'kangourou'
    when 'vertical_jumps' then 'chat'
    when 'throws' then 'ours'
    when 'combined' then 'renard'
  end
$$;

revoke execute on function band_animal(text) from public, anon, authenticated;

-- The players who agreed to appear in the ranking of a family, with each animal they practise.
create function private.family_ranking_animals()
returns table (profile_id uuid, animal text)
language sql stable security definer set search_path = public as $$
  select distinct pd.profile_id, band_animal(d.family)
  from player_details pd
  cross join lateral unnest(pd.disciplines) as practised(name)
  join disciplines d on d.name = practised.name
  where pd.family_ranking and band_animal(d.family) is not null
$$;

revoke execute on function private.family_ranking_animals() from public, anon, authenticated;

-- The players of a family who agreed to appear in its ranking: their ids only.
create function family_ranking_members(p_animal text)
returns table (profile_id uuid)
language sql stable security definer set search_path = public as $$
  select a.profile_id from private.family_ranking_animals() a where a.animal = p_animal
$$;

revoke execute on function family_ranking_members(text) from public, anon;
grant execute on function family_ranking_members(text) to authenticated;

-- How many players agreed to appear in the ranking of each family (families without any: absent).
create function family_ranking_counts()
returns table (animal text, players int)
language sql stable security definer set search_path = public as $$
  select a.animal, count(*)::int from private.family_ranking_animals() a group by a.animal
$$;

revoke execute on function family_ranking_counts() from public, anon;
grant execute on function family_ranking_counts() to authenticated;
