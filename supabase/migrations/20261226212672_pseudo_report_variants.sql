-- #2672: a reported player emptied the admin's queue by changing a capital, an accent or a space of
-- their pseudo: the reports were compared to the letter. They now follow private.pseudo_key(), the
-- key that already refuses a replaced pseudo (FT132, #2388).
-- - what waits on a pseudo is written once, in private.waiting_pseudo_reports: the queue, the list,
--   the counter and the file of a player read it;
-- - one report per player and pseudo, whatever its variant; the older ones count for one player.

-- Letters of any script count, and a pseudo without letter nor digit is its own key (without its
-- spaces): « ++ » and « == » shared an empty one, « Иван2 » and « Олег2 » the key « 2 ».
create or replace function private.pseudo_key(p_pseudo text) returns text
language sql stable set search_path = public as $$
  select coalesce(
    nullif(regexp_replace(lower(extensions.unaccent(normalize(p_pseudo, NFKC))),
                          '[^[:alnum:]]', '', 'g'), ''),
    regexp_replace(p_pseudo, '\s', '', 'g'))
$$;

-- 1. What waits -----------------------------------------------------------------------------------

-- One row per player who reported the pseudo a player has now, with their first report.
create view private.waiting_pseudo_reports as
  select distinct on (pr.player_id, pr.user_id) pr.player_id, pr.user_id, pr.reason, pr.created_at
  from pseudo_reports pr join profiles p on p.id = pr.player_id
  where pr.dismissed_at is null and private.pseudo_key(pr.pseudo) = private.pseudo_key(p.pseudo)
  order by pr.player_id, pr.user_id, pr.created_at, pr.pseudo;
revoke all on private.waiting_pseudo_reports from public, anon, authenticated;

-- As in 20261226172388_pseudo_reports.sql, with this view.
create or replace view private.player_reports as
  select l.owner_id as user_id, l.id as league_id, null::uuid as reaction_id, null::uuid as pseudo_of
  from league_reports lr join leagues l on l.id = lr.league_id
  union all
  select r.user_id, null, r.id, null
  from moment_reaction_reports rr join moment_reactions r on r.id = rr.reaction_id
  where rr.dismissed_at is null and r.hidden_at is null
  union all
  select player_id, null, null, player_id from private.waiting_pseudo_reports;

-- As in 20261226181925_report_queue.sql, with this view.
create or replace view private.waiting_reports as
  select 'league' as kind, l.id as target_id, l.owner_id as author_id, null::text as code,
         l.name as league, null::text as moment, count(*) as players,
         min(lr.created_at) as first_at, max(lr.created_at) as last_at
  from league_reports lr join leagues l on l.id = lr.league_id
  group by l.id
  union all
  select r.kind, r.id, r.user_id, r.code, l.name, m.kind, count(*),
         min(rr.created_at), max(rr.created_at)
  from moment_reaction_reports rr
  join moment_reactions r on r.id = rr.reaction_id
  join leagues l on l.id = r.league_id
  join league_moments m on m.league_id = r.league_id and m.key = r.moment_key
  where rr.dismissed_at is null and r.hidden_at is null
  group by r.id, l.id, m.id
  union all
  select 'pseudo', player_id, player_id, mode() within group (order by reason), null, null,
         count(*), min(created_at), max(created_at)
  from private.waiting_pseudo_reports
  group by player_id;

-- 2. The functions ----------------------------------------------------------------------------------

-- Rewritten from their current definition, one passage each, so nothing else changes; a passage not
-- found (or found twice) stops the migration.
do $$
declare
  v record;
  v_def text;
begin
  for v in
    select * from (values
      ('admin_player_file(uuid)',
       'from pseudo_reports pr
              where pr.player_id = p.id and pr.pseudo = p.pseudo and pr.dismissed_at is null',
       'from private.waiting_pseudo_reports pr
              where pr.player_id = p.id'),
      ('report_pseudo(text, text)',
       'where player_id = v_player and pseudo = p_pseudo and user_id = auth.uid()',
       'where player_id = v_player and user_id = auth.uid()
               and private.pseudo_key(pseudo) = private.pseudo_key(p_pseudo)'),
      ('admin_decide_report(text, uuid, text, text)',
       'and pseudo = (select pseudo from profiles where id = p_target)',
       'and private.pseudo_key(pseudo)
          = (select private.pseudo_key(p.pseudo) from profiles p where p.id = p_target)'),
      ('private.undo_report_decision(admin_actions)',
       'and pseudo = v.payload ->> ''pseudo'' and dismissed_at = v.at',
       'and dismissed_at = v.at
      and private.pseudo_key(pseudo) = private.pseudo_key(v.payload ->> ''pseudo'')')
    ) as t(fn, was, becomes)
  loop
    v_def := pg_get_functiondef(v.fn::regprocedure);
    if (length(v_def) - length(replace(v_def, v.was, ''))) / length(v.was) <> 1 then
      raise exception 'passage not found once in %', v.fn;
    end if;
    execute replace(v_def, v.was, v.becomes);
  end loop;
end $$;

-- The pseudos I reported, as their player writes them now.
create or replace function my_pseudo_reports() returns table (pseudo text)
language sql stable security definer set search_path = public as $$
  select p.pseudo
  from pseudo_reports r join profiles p on p.id = r.player_id
  where r.user_id = auth.uid() and private.pseudo_key(r.pseudo) = private.pseudo_key(p.pseudo)
  group by p.id
  order by max(r.created_at) desc
$$;
