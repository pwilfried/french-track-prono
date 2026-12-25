-- #1311: the values of the prediction jokers (Double ×2, Miroir +5, Sabotage -50 %…) are rules of
-- the scale like the others: set by the admin, kept in scale_versions, and counted for a
-- competition as they were at its first lock (competition_scale(), #1309). « Filet » and « Espion »
-- have no value. The same bounds in the app: JOKER_SETTINGS, src/domain/joker-values.ts.
-- The back-office ranking of a league is now computed by the app, with the code of the league page:
-- admin_league_members() counted neither Chrono, nor Miroir, nor Sabotage. The database only gives
-- what the league counts (admin_league_counting()).
-- Error codes: 22023 a value out of its bounds, 42501 not an admin.

alter table scoring_rules
  add column min_value numeric,
  add column max_value numeric,
  -- The values allowed go from min_value to max_value, one step after the other.
  add column step numeric check (step > 0),
  add constraint scoring_rules_bounds_check check (
    num_nulls(min_value, max_value, step) in (0, 3)
    and (step is null or (value between min_value and max_value
                          and mod(value - min_value, step) = 0)));

-- The competitions already locked take these first values, the ones they were played with.
insert into scoring_rules (key, value, min_value, max_value, step, description) values
  ('joker_double',         2,  1.5, 3,  0.5, 'Joker Double : points de l''épreuve multipliés par'),
  ('joker_all_or_nothing', 3,  2,   5,  0.5, 'Joker Tout ou rien : podium parfait multiplié par'),
  ('joker_outsider',       2,  1.5, 3,  0.5, 'Joker Outsider : cote de « Autre athlète » multipliée par'),
  ('joker_cocorico',       2,  1.5, 3,  0.5, 'Joker Cocorico : bonne place d''un Français multipliée par'),
  ('joker_sabotage',       50, 25,  75, 5,   'Joker Sabotage : pourcentage des points retiré'),
  ('joker_mirror',         5,  0,   10, 1,   'Joker Miroir : points ajoutés à ceux du leader'),
  ('joker_chrono',         15, 5,   30, 1,   'Joker Chrono : points dans la marge');

-- As in 20261225131309_scale_per_competition.sql, with the bounds of a rule that has some.
create or replace function private.write_scoring_rule(p_key text, p_value numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_before numeric;
begin
  if p_value is null or p_value < 0 or p_value in ('NaN', 'Infinity')
     or (p_key = 'flair_threshold' and p_value > 1) then
    raise exception 'invalid value' using errcode = '22023';
  end if;
  select value into v_before from scoring_rules where key = p_key for update;
  if not found then
    raise exception 'unknown rule' using errcode = 'FT007';
  end if;
  update scoring_rules set value = p_value where key = p_key;
  return v_before;
exception when check_violation then
  raise exception 'value out of its bounds' using errcode = '22023';
end $$;
revoke execute on function private.write_scoring_rule(text, numeric)
  from public, anon, authenticated;

drop function admin_league_members(uuid);

-- What the ranking of a league is made of, for the back-office: its competitions, its families,
-- its members (the ones gone too) with their predictions added and the competitions they are
-- excluded from, the jokers played. Null for an unknown league.
create function admin_league_counting(p_league uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the members of a league' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'id', l.id,
      'owner_id', l.owner_id,
      'competitions', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug,
                                                                    'added_at', lc.added_at)), '[]')
                       from league_competitions lc join competitions c on c.id = lc.competition_id
                       where lc.league_id = l.id),
      'families', (select coalesce(jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)), '[]')
                   from league_families f where f.league_id = l.id),
      'members', (select coalesce(jsonb_agg(m.period || jsonb_build_object(
                           'pseudo', p.pseudo, 'bib_number', p.bib_number,
                           'bib_color', p.bib_color)), '[]')
                  from jsonb_array_elements(private.league_member_periods(l.id)) m(period)
                  join profiles p on p.id = (m.period ->> 'user_id')::uuid),
      'excluded', (select coalesce(jsonb_agg(to_jsonb(x)), '[]')
                   from league_ranking_exclusions(l.id) x),
      'jokers', (select coalesce(jsonb_agg(to_jsonb(j)), '[]') from league_joker_plays_of(l.id) j))
    from leagues l where l.id = p_league);
end $$;
revoke execute on function admin_league_counting(uuid) from public, anon;
grant execute on function admin_league_counting(uuid) to authenticated;
