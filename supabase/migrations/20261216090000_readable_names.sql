-- #1762 (break-check of v0.49): a name typed through the API dodged the banned words and the
-- league name rules with an invisible character (« Ligue Off<U+200B>icielle »), a line break, a
-- right-to-left override (U+202E) or a look-alike letter from another script (Cyrillic « о »).
-- Same rules as src/domain/banned-names.ts and validateLeagueName (src/domain/league.ts).
-- Error codes: FT076 invalid league name (FT010 banned name and FT013 banned pseudo as before).

-- A name we cannot read is treated as banned: printable ASCII, Latin-1 and Latin Extended-A
-- without the no-break space (U+00A0) and the soft hyphen (U+00AD), the curly apostrophe and the
-- emoji are the only characters checked against the list. Covers public leagues, pseudos and
-- clubs.
create or replace function is_banned_name(p_name text) returns boolean
language plpgsql stable set search_path = public, extensions as $$
declare
  v_plain text;
  v_words text[] := '{}';
  v_token text;
  v_previous text := '';
begin
  if p_name !~ '^[ -~\u00A1-\u00AC\u00AE-\u017F\u2019\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\U0001F1E6-\U0001F1FF\U0001F300-\U0001FAFF]*$' then
    return true;
  end if;
  v_plain := lower(extensions.unaccent(regexp_replace(p_name, '([a-z])([A-Z])', '\1 \2', 'g')));
  if v_plain ~ '[a-z0-9-]+\.(com|fr|net|org|io|be|ch|info|bet)\M' then
    return true;
  end if;
  foreach v_token in array regexp_split_to_array(v_plain, '[^a-z0-9]+') loop
    continue when v_token = '';
    if length(v_token) = 1 and length(v_previous) = 1 then
      v_words[cardinality(v_words)] := v_words[cardinality(v_words)] || v_token;
    else
      v_words := v_words || v_token;
    end if;
    v_previous := v_token;
  end loop;
  return exists (
    select 1 from unnest(v_words) w
    where w = any(array['con', 'cons', 'pd', 'fdp', 'ntm', 'ffa', 'www', 'http', 'https', 'pute', 'putes'])
       or w ~ '^(officiel|connard|encul|salop|merde|niqu|batard)'
  );
end $$;

-- Every league name, whoever writes it (create_league, create_manager_league, the admin renames,
-- a direct insert), follows validateLeagueName: trimmed, no double space, 2 to 40 characters,
-- Latin letters (accents included), digits, emoji and simple punctuation. A missing name or a
-- length out of bounds is left to the table constraints (23502, 23514), as before (#1623).
create function refuse_invalid_league_name() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.name is null or char_length(new.name) not between 2 and 40 then
    return new;
  end if;
  if new.name <> btrim(new.name, ' ')
     or position('  ' in new.name) > 0
     or new.name !~ '^[A-Za-z0-9\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\U0001F1E6-\U0001F1FF\U0001F300-\U0001FAFF ''\u2019.,!?&_()#+-]+$' then
    raise exception 'invalid league name' using errcode = 'FT076';
  end if;
  return new;
end $$;
revoke execute on function refuse_invalid_league_name() from public, anon, authenticated;

create trigger leagues_refuse_invalid_name
before insert or update of name on leagues
for each row execute function refuse_invalid_league_name();

create trigger manager_leagues_refuse_invalid_name
before insert or update of name on manager_leagues
for each row execute function refuse_invalid_league_name();
