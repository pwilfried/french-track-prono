-- The general ranking added up in the database, one page at a time (#1854). /classement read every
-- score line of the season (one per player and per final) and added them up in the app: 30 000
-- rows for 1 000 players and 30 finals. A visitor's lines were cut at 20 000 by
-- public_ranking_lines, a player's at 1 000 by PostgREST (max_rows): past that, the ranking was
-- wrong without a word. Now:
--   ranking_page   one line per player, already ranked (R9), the page asked plus the caller's line
--                  and what « Ta place » needs around it;
--   club_ranking   one line per club (#386), its players with their points.
-- Neither returns a player's id (#1357): the caller's own line is marked is_me.

-- The totals of each player over the competitions given (R9: points, then perfect podiums, then
-- winners found), for the players of a family of the band who agreed (#1342) when p_family is
-- given. A blocked player stays out, but for themselves and an admin, as the row security of
-- score_events says.
create function private.ranking_totals(p_competitions text[], p_family text)
returns table (user_id uuid, points int, perfect_podiums int, winners_found int)
language sql stable set search_path = public, pg_temp as $$
  select s.user_id, sum(s.points)::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]'))::int
  from competitions co
  join score_events s on s.competition_id = co.id
  join profiles p on p.id = s.user_id
  where co.slug = any(p_competitions)
    and (p.blocked_at is null or p.id = auth.uid() or is_admin())
    and (p_family is null
         or s.user_id in (select a.profile_id from private.family_ranking_animals() a
                          where a.animal = p_family))
  group by s.user_id
$$;
revoke execute on function private.ranking_totals(text[], text) from public, anon, authenticated;

-- One page of the general ranking of the competitions given (#1854): the players at positions
-- p_offset + 1 to p_offset + p_limit (100 at most), plus the caller's line, their two neighbours
-- on each side, the last player ranked ahead of them and the first one behind. `line_no` orders
-- the lines (ties listed by pseudo, as the domain does); `players` counts every player ranked.
-- `change`: places won since the ranking of the competitions p_previous (#661), null for a player
-- who was not ranked in it or when p_previous is null. A family ranking (p_family) is for a
-- signed-in player only, as family_ranking_members.
create function public.ranking_page(
  p_competitions text[],
  p_previous text[] default null,
  p_family text default null,
  p_offset int default 0,
  p_limit int default 50
)
returns table (
  line_no         int,
  rank            int,
  pseudo          text,
  bib_number      smallint,
  bib_color       text,
  club_id         uuid,
  club_name       text,
  points          int,
  perfect_podiums int,
  winners_found   int,
  change          int,
  is_me           boolean,
  players         int
)
language sql stable security definer set search_path = public, pg_temp as $$
  with now_totals as (
    select * from private.ranking_totals(p_competitions, p_family)
    where p_family is null or auth.uid() is not null
  ), before_totals as (
    select * from private.ranking_totals(
      array(select unnest(p_previous) intersect select unnest(p_competitions)), p_family)
    where p_previous is not null
  ), before_ranks as (
    select b.user_id,
           rank() over (order by b.points desc, b.perfect_podiums desc, b.winners_found desc) as rank
    from before_totals b
  ), ranked as (
    select t.user_id, t.points, t.perfect_podiums, t.winners_found,
           p.pseudo, p.bib_number, p.bib_color, c.id as club_id, c.name as club_name,
           rank() over (order by t.points desc, t.perfect_podiums desc, t.winners_found desc)
             as rank,
           row_number() over (order by t.points desc, t.perfect_podiums desc,
                              t.winners_found desc, p.pseudo collate "fr-x-icu", t.user_id)
             as line_no,
           count(*) over () as players,
           coalesce(t.user_id = auth.uid(), false) as is_me
    from now_totals t
    join profiles p on p.id = t.user_id
    left join clubs c on c.id = p.club_id and c.validated
  ), me as (
    select r.line_no, r.rank from ranked r where r.is_me
  ), around as (
    select (select max(r.line_no) from ranked r, me where r.rank < me.rank) as ahead,
           (select min(r.line_no) from ranked r, me where r.rank > me.rank) as behind
  )
  select r.line_no::int, r.rank::int, r.pseudo, r.bib_number, r.bib_color, r.club_id,
         r.club_name, r.points, r.perfect_podiums, r.winners_found,
         (b.rank - r.rank)::int, r.is_me, r.players::int
  from ranked r
  left join before_ranks b on b.user_id = r.user_id and p_previous is not null
  where (r.line_no > greatest(coalesce(p_offset, 0), 0)
         and r.line_no <= greatest(coalesce(p_offset, 0), 0)
                           + least(greatest(coalesce(p_limit, 50), 0), 100))
     or exists (select 1 from me where abs(r.line_no - me.line_no) <= 2)
     or r.line_no in (select ahead from around union all select behind from around)
  order by r.line_no
$$;
revoke execute on function public.ranking_page(text[], text[], text, int, int)
  from public, anon, authenticated;
grant execute on function public.ranking_page(text[], text[], text, int, int)
  to anon, authenticated;

-- The clubs ranked on the average points of their players over the competitions given (#386): a
-- club needs p_min_players players with a line to be ranked; equal averages (one decimal) share
-- the rank. Each club comes with its players, best first: pseudo, points, and `me` for the caller.
create function public.club_ranking(p_competitions text[], p_min_players int default 3)
returns table (
  club_id   uuid,
  club_name text,
  players   int,
  average   numeric,
  rank      int,
  members   jsonb
)
language sql stable security definer set search_path = public, pg_temp as $$
  with players as (
    select t.user_id, t.points, p.pseudo, c.id as club_id, c.name as club_name
    from private.ranking_totals(p_competitions, null) t
    join profiles p on p.id = t.user_id
    join clubs c on c.id = p.club_id and c.validated
  ), clubs_ as (
    select x.club_id, min(x.club_name) as club_name, count(*)::int as players,
           round(avg(x.points)::numeric, 1) as average,
           jsonb_agg(jsonb_build_object('pseudo', x.pseudo, 'points', x.points,
                                        'me', coalesce(x.user_id = auth.uid(), false))
                     order by x.points desc, x.pseudo collate "fr-x-icu") as members
    from players x
    group by x.club_id
    having count(*) >= greatest(coalesce(p_min_players, 3), 1)
  )
  select k.club_id, k.club_name, k.players, k.average,
         (rank() over (order by k.average desc))::int, k.members
  from clubs_ k
  order by k.average desc, k.club_name collate "fr-x-icu", k.club_id
$$;
revoke execute on function public.club_ranking(text[], int) from public, anon, authenticated;
grant execute on function public.club_ranking(text[], int) to anon, authenticated;

-- Read by nothing any more: the general and club rankings come added up (#1854).
drop function public.public_ranking_lines(text);
