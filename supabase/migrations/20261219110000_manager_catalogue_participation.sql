-- #1266: the mercato catalogue shows how often an athlete runs. Each row gains the races and the
-- classed competitions of the athlete's main event in the reference season, all levels together
-- (private.athlete_participation_levels and private.reference_season, #1345): the player reads
-- « n % participation » and the « Régulier » tag as in the Athletes view.
drop function manager_catalogue(uuid);
create function manager_catalogue(p_league uuid)
returns table (athlete_id uuid, slug text, name text, country_code text, sex text,
               discipline text, family text, pb text, sb text, price int, available boolean,
               races int, scheduled int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_manager_member(p_league) then
    raise exception 'only a participant reads the catalogue' using errcode = '42501';
  end if;
  return query
  with part as (
    select p.athlete_id as athlete, sum(p.races)::int as races, sum(p.scheduled)::int as scheduled
    from private.athlete_participation_levels(null) p
    where p.season = private.reference_season()
    group by p.athlete_id
  )
  select a.id, a.slug, a.name, a.country_code::text, a.gender::text, d.name, d.family,
         (select r.mark from athlete_records r
          where r.athlete_id = a.id and r.discipline = d.name and r.kind = 'pr'),
         (select r.mark from athlete_records r
          where r.athlete_id = a.id and r.discipline = d.name and r.kind = 'sb'),
         a.manager_price,
         not exists (select 1 from manager_awards w
                     where w.league_id = p_league and w.athlete_id = a.id),
         coalesce(pt.races, 0), coalesce(pt.scheduled, 0)
  from athletes a
  join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
  join disciplines d on d.name = ad.discipline
  left join part pt on pt.athlete = a.id
  where a.manager_price is not null and a.kind = 'athlete' and a.gender in ('F', 'M')
    and d.family <> 'relay'
  order by a.name;
end $$;
revoke execute on function manager_catalogue(uuid) from public, anon;
grant execute on function manager_catalogue(uuid) to authenticated;
