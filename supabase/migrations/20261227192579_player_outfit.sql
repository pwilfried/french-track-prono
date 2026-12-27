-- #2579: the bib becomes an outfit: an animal, a singlet (a pattern and two colours), a number and
-- an accessory (the same lists as src/domain/outfit.ts). bib_color stays the colour of the singlet
-- and bib_number the number, so what reads the bib does not change.

-- 1. The columns -------------------------------------------------------------------------------------

-- The players of today: the hare, a plain singlet in the colour of their bib, no accessory.
alter table profiles
  add column animal text not null default 'lievre'
    constraint profiles_animal_known check (animal in
      ('lievre', 'guepard', 'impala', 'kangourou', 'chat', 'ours', 'renard')),
  add column singlet_pattern text not null default 'plain'
    constraint profiles_singlet_pattern_known
      check (singlet_pattern in ('plain', 'band', 'diag', 'side')),
  add column pattern_color text
    constraint profiles_pattern_color_known
      check (pattern_color in ('blue', 'red', 'gold', 'green', 'white', 'night')),
  add column accessory text not null default 'none'
    constraint profiles_accessory_known
      check (accessory in ('none', 'headband', 'glasses', 'laurel'));
update profiles set pattern_color = bib_color;
alter table profiles
  alter column pattern_color set not null,
  add constraint profiles_two_colors check (singlet_pattern = 'plain' or pattern_color <> bib_color),
  -- A new player: the pattern is drawn here, the colour of the pattern by the trigger below (it
  -- depends on the colour of the singlet).
  alter column singlet_pattern
    set default (array['plain', 'band', 'diag', 'side'])[1 + floor(random() * 4)::int];

-- The outfit is public, as the bib is: these four columns and no other.
grant select (animal, singlet_pattern, pattern_color, accessory) on profiles to authenticated;

-- 2. What a player won -------------------------------------------------------------------------------

-- The hare is everyone's. Another animal comes with the first point in its family, whatever the
-- season; the laurel with the gold trophy of a predictions league, which asks for 4 players
-- (leagueTrophies, src/domain/trophies.ts).
create function private.outfit_unlocks(p_user uuid) returns table (animals text[], laurel boolean)
language sql stable set search_path = public as $$
  select array(select 'lievre'
               union
               select band_animal(d.family)
               from score_events s
               join events e on e.id = s.event_id
               join disciplines d on d.name = e.discipline
               where s.user_id = p_user and s.points > 0 and band_animal(d.family) is not null),
         exists (select 1 from trophies t
                 where t.user_id = p_user and t.kind = 'league' and t.metal = 'gold')
$$;
revoke execute on function private.outfit_unlocks(uuid) from public, anon, authenticated;

-- What the signed-in player won, and nobody else: the best families of a player stay theirs.
create function my_outfit_unlocks() returns table (animals text[], laurel boolean)
language sql stable security definer set search_path = public as $$
  select * from private.outfit_unlocks((select auth.uid()))
$$;
revoke execute on function my_outfit_unlocks() from public, anon;
grant execute on function my_outfit_unlocks() to authenticated;

-- 3. The check on every write ------------------------------------------------------------------------

-- Only what changes is checked: an animal or a laurel already worn stays when a corrected result
-- takes its point or its trophy back.
create function private.dress_player() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_animal boolean := new.animal <> 'lievre';
  v_laurel boolean := new.accessory = 'laurel';
  v_won record;
begin
  if tg_op = 'INSERT' then
    if new.pattern_color is null then
      new.pattern_color := (select c from unnest(array['blue', 'red', 'gold', 'green', 'white', 'night']) c
                            where c is distinct from new.bib_color order by random() limit 1);
    end if;
  else
    v_animal := v_animal and new.animal is distinct from old.animal;
    v_laurel := v_laurel and new.accessory is distinct from old.accessory;
    -- The singlet alone takes the colour of its pattern (the bib form only knows that colour): the
    -- two are swapped, rather than a refusal the player could not understand.
    if new.pattern_color = new.bib_color and new.pattern_color = old.pattern_color
       and new.singlet_pattern <> 'plain' and new.bib_color <> old.bib_color then
      new.pattern_color := old.bib_color;
    end if;
  end if;

  if v_animal or v_laurel then
    -- This trigger runs before row security, with the rights of its owner: a profile sent with the id
    -- of another player is refused before looking at what that player won, or the error would tell it.
    -- Only the server (service_role, or SQL without a session) dresses someone else.
    if coalesce(auth.role(), 'service_role') <> 'service_role' and new.id is distinct from auth.uid() then
      raise exception 'only the player can wear this part of the outfit' using errcode = '42501';
    end if;
    select * into v_won from private.outfit_unlocks(new.id);
    if (v_animal and new.animal <> all (v_won.animals)) or (v_laurel and not v_won.laurel) then
      raise exception 'this part of the outfit is not won yet' using errcode = 'FT140';
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.dress_player() from public, anon, authenticated;
create trigger dress_player before insert or update on profiles
for each row execute function private.dress_player();
