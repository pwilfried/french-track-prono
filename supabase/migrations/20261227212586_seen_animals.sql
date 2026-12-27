-- #2586: an animal newly won is celebrated once, on the profile. player_details.seen_animals keeps
-- the animals the player was told about. It only hides an announcement from its own player: what is
-- won is still decided by private.outfit_unlocks.

alter table player_details
  add column seen_animals text[] not null default '{}'
    constraint player_details_seen_animals_known check (seen_animals <@ array[
      'lievre', 'guepard', 'impala', 'kangourou', 'chat', 'ours', 'renard']);

-- The animals won before this migration count as seen (no retroactive celebration).
insert into player_details (profile_id, seen_animals)
select p.id, won.animals
from profiles p, private.outfit_unlocks(p.id) won
where cardinality(won.animals) > 1
on conflict (profile_id) do update set seen_animals = excluded.seen_animals;

-- The signed-in player's animals not announced yet, each with the first final that gave a point in
-- its family. The hare is everyone's and is never announced.
create function my_new_animals() returns table (animal text, discipline text, gender text)
language sql stable security definer set search_path = public as $$
  select distinct on (band_animal(d.family)) band_animal(d.family), e.discipline, e.gender::text
  from score_events s
  join events e on e.id = s.event_id
  join disciplines d on d.name = e.discipline
  where s.user_id = (select auth.uid()) and s.points > 0
    and band_animal(d.family) <> 'lievre'
    and band_animal(d.family) <> all (coalesce(
      (select seen_animals from player_details where profile_id = (select auth.uid())), '{}'))
  order by band_animal(d.family), e.starts_at, e.id
$$;
revoke execute on function my_new_animals() from public, anon;
grant execute on function my_new_animals() to authenticated;

-- Added in one statement, so two tabs do not erase each other's.
create function mark_my_animals_seen(p_animals text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into player_details as d (profile_id, seen_animals)
  values (auth.uid(), array(select distinct unnest(p_animals)))
  on conflict (profile_id) do update
    set seen_animals = array(select distinct unnest(d.seen_animals || excluded.seen_animals));
end $$;
revoke execute on function mark_my_animals_seen(text[]) from public, anon;
grant execute on function mark_my_animals_seen(text[]) to authenticated;
