-- #2824: player_details.seen_animals keeps each animal once, whatever writes it. A player can write
-- their own row without mark_my_animals_seen, and could store a list of any length. The trigger that
-- already did it for the disciplines now does it for both lists, so it takes the name of the table.

alter function check_player_disciplines() rename to check_player_details;
alter trigger player_details_disciplines on player_details rename to player_details_check;

-- Only disciplines of the `disciplines` table; each discipline and each seen animal once.
create or replace function check_player_details() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (select 1 from unnest(new.disciplines) d where d not in (select name from disciplines)) then
    raise exception 'unknown discipline' using errcode = '23503';
  end if;
  new.disciplines := array(select distinct unnest(new.disciplines));
  new.seen_animals := array(select distinct unnest(new.seen_animals));
  new.updated_at := now();
  return new;
end $$;

-- The lists already too long: writing them again is enough, the trigger shortens them.
update player_details set seen_animals = seen_animals
where cardinality(seen_animals) > (select count(distinct animal) from unnest(seen_animals) animal);
