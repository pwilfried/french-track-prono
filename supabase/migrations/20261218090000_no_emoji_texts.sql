-- #1851: the database serves no emoji any more. The last ones were the icon of each badge
-- (`badges.emoji`, readable by every player, read by no screen) and the default icon of each
-- league (`leagues.emoji`, never chosen by a player, shown only in the back-office list). Both
-- columns go; no player data is lost. The back-office list of leagues returns the same rows
-- without the icon (a new return type, so the function is dropped and created again).

drop function admin_list_leagues();

alter table leagues drop column emoji;
alter table badges drop column emoji;

create function admin_list_leagues()
returns table (league_id uuid, name text, is_public boolean, owner text,
               created_at timestamptz, member_count bigint, report_count bigint,
               competitions text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin lists leagues' using errcode = '42501';
  end if;
  return query
  select l.id, l.name, l.is_public, p.pseudo, l.created_at,
         (select count(*) from league_members m where m.league_id = l.id),
         (select count(*) from league_reports r where r.league_id = l.id),
         coalesce((select array_agg(c.name order by c.starts_on)
                   from league_competitions lc join competitions c on c.id = lc.competition_id
                   where lc.league_id = l.id), '{}')
  from leagues l
  left join profiles p on p.id = l.owner_id
  order by l.created_at desc, l.id;
end $$;

revoke execute on function admin_list_leagues() from public, anon;
grant execute on function admin_list_leagues() to authenticated;
