-- #3031: « Methodique » could be taken next to « Méthodique »: the unique index of the pseudos only
-- folded the capitals. It now follows private.pseudo_key() (#2672), so capitals, accents and
-- separators do not make another pseudo.

-- An index needs an immutable function. The body is the one of 20261226212672: only
-- extensions.unaccent is declared stable, because its dictionary could be edited, which nothing
-- here does. Whoever edits it reindexes profiles_pseudo_key.
alter function private.pseudo_key(text) immutable;
-- The index computes the key with the rights of the one who writes the profile. It reads no table,
-- and the API does not expose the private schema.
grant execute on function private.pseudo_key(text) to authenticated, service_role;

-- Pseudos already carried twice: an admin keeps it, then the oldest profile. The others get a
-- provisional one, as from admin_replace_pseudo(), without a warning: they did nothing wrong.
do $$
declare
  v_id uuid;
  v_new text;
begin
  for v_id in
    select id from (
      select id, row_number() over (partition by private.pseudo_key(pseudo)
                                    order by is_admin desc, created_at, id) as rank
      from profiles) p
    where rank > 1
  loop
    loop
      v_new := 'Joueur_' || (100000 + floor(random() * 900000)::int);
      exit when not exists (select 1 from profiles
                            where private.pseudo_key(pseudo) = private.pseudo_key(v_new));
    end loop;
    update profiles set pseudo = v_new where id = v_id;
  end loop;
end $$;

create unique index profiles_pseudo_key on profiles (private.pseudo_key(pseudo));
drop index profiles_pseudo_lower_key;
