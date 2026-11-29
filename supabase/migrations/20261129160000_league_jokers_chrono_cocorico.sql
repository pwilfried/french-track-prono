-- #1248 (v0.34): two more jokers of the prediction leagues, « Chrono » and « Cocorico » (mock-up
-- « Nouveaux jokers » validated by the owner on 29 Nov 2026). The common rules of #1247 do not
-- change: one card per event and per league, each card once in the league, secret until the lock,
-- never in the general ranking. Their points are computed in TypeScript
-- (src/domain/league-jokers.ts), never here.
--
-- - « Chrono »: put down with the winner's mark (`mark`, in the unit of the discipline, plausible
--   for it: `mark_in_range`, the bounds of a predicted mark). +15 in the league when the mark
--   of the winner is within the margin of the family. Once the points of the event exist without
--   the winner's mark in the results, the card goes back to the hand.
-- - « Cocorico »: the right-place points of each French athlete of the podium count twice. Greyed
--   (refused here) at a national competition (`competitions.scope = 'france'`, already set in the
--   back-office) and on an event without a French athlete on the start list.
--
-- A league created from now on receives them (they are active in the catalogue); a league already
-- there keeps the jokers it received (rule of 22 Nov 2026).
--
-- Error codes, besides those of 20261129140000: FT055 a mark missing, unreadable or implausible
-- for a chrono, or a mark on another joker; FT056 the cocorico where it is greyed.

insert into jokers (game, kind, position) values
  ('predictions', 'chrono', 8),
  ('predictions', 'cocorico', 9);

-- The winner's mark of a chrono. A chrono given back stays (like a missed sabotage) and its card
-- can be played again elsewhere: it is not unique per league either.
alter table league_joker_plays
  add column mark numeric,
  add constraint league_joker_plays_mark_check check ((kind = 'chrono') = (mark is not null));
drop index league_joker_plays_once;
create unique index league_joker_plays_once on league_joker_plays (league_id, user_id, kind)
  where kind not in ('sabotage', 'chrono');

-- True when a chrono goes back to the hand: the points of its event exist and the results carry no
-- mark for the winner.
create function private.chrono_given_back(p_league uuid, p_user uuid, p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_joker_plays p
                 where p.league_id = p_league and p.user_id = p_user and p.event_id = p_event
                   and p.kind = 'chrono')
     and exists (select 1 from score_events s where s.event_id = p_event)
     and not exists (select 1 from results r
                     where r.event_id = p_event and r.rank = 1
                       and nullif(btrim(r.mark), '') is not null)
$$;
revoke execute on function private.chrono_given_back(uuid, uuid, uuid)
  from public, anon, authenticated;

-- True when a card played on an event went back to the hand: a sabotage that missed, a chrono
-- given back.
create function private.joker_given_back(p_league uuid, p_user uuid, p_event uuid, p_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_kind
           when 'sabotage' then private.sabotage_missed(p_league, p_user, p_event)
           when 'chrono' then private.chrono_given_back(p_league, p_user, p_event)
           else false
         end
$$;
revoke execute on function private.joker_given_back(uuid, uuid, uuid, text)
  from public, anon, authenticated;

-- True when the cocorico may be played on the event: not a national competition, and a French
-- athlete on the start list (same rule as `cocoricoAllowed`).
create function private.cocorico_allowed(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select c.scope <> 'france'
       and exists (select 1 from entries x join athletes a on a.id = x.athlete_id
                   where x.event_id = e.id and a.country_code = 'FRA')
    from events e join competitions c on c.id = e.competition_id
    where e.id = p_event), false)
$$;
revoke execute on function private.cocorico_allowed(uuid) from public, anon, authenticated;

-- The jokers played in a league that the signed-in player may see (rule of 20261129140000), each
-- with the mark of a chrono and whether the card went back to the hand.
drop function league_joker_plays_of(uuid);
create function league_joker_plays_of(p_league uuid)
returns table (user_id uuid, event_id uuid, kind text, target_id uuid, mark numeric,
               played_at timestamptz, missed boolean)
language sql stable security definer set search_path = public as $$
  select jp.user_id, jp.event_id, jp.kind, jp.target_id, jp.mark, jp.played_at,
         private.joker_given_back(jp.league_id, jp.user_id, jp.event_id, jp.kind)
  from league_joker_plays jp
  where jp.league_id = p_league
    and (jp.user_id = auth.uid()
         or (is_league_member(p_league) and not private.event_open(jp.event_id)
             and (jp.kind <> 'sabotage'
                  or exists (select 1 from score_events s where s.event_id = jp.event_id)))
         or is_admin())
$$;
revoke execute on function league_joker_plays_of(uuid) from public, anon;
grant execute on function league_joker_plays_of(uuid) to authenticated;

-- Plays a joker of the league on the signed-in player's prediction of the event, before the lock;
-- `p_target` is the member aimed at by a sabotage, `p_mark` the winner's mark of a chrono. A joker
-- already on the event is replaced (a chrono with another mark too), except the spy.
drop function play_league_joker(uuid, uuid, text, uuid);
create function play_league_joker(p_league uuid, p_event uuid, p_kind text,
                                  p_target uuid default null, p_mark numeric default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_on_event text;
  v_target uuid;
  v_mark numeric;
  v_mine bigint;
begin
  if v_uid is null or not is_league_member(p_league) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  if not private.event_open(p_event) then
    raise exception 'the event is locked' using errcode = 'FT043';
  end if;
  if not exists (select 1 from league_jokers where league_id = p_league and kind = p_kind)
     or exists (select 1 from league_joker_plays
                where league_id = p_league and user_id = v_uid and kind = p_kind
                  and event_id <> p_event
                  and not private.joker_given_back(league_id, user_id, event_id, kind)) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  if not private.league_counts_event(p_league, p_event)
     or not exists (select 1 from league_predictions
                    where league_id = p_league and user_id = v_uid and event_id = p_event) then
    raise exception 'the prediction is not in the league' using errcode = 'FT047';
  end if;
  if p_kind = 'sabotage' then
    if p_target is null or p_target = v_uid
       or not exists (select 1 from league_members where league_id = p_league and user_id = p_target) then
      raise exception 'a sabotage needs another member of the league' using errcode = 'FT048';
    end if;
  elsif p_target is not null then
    raise exception 'only a sabotage has a target' using errcode = 'FT048';
  end if;
  if p_kind = 'mirror' then
    select points into v_mine from private.league_member_points(p_league) where user_id = v_uid;
    if (select count(*) from private.league_member_points(p_league)
        where user_id <> v_uid and points > coalesce(v_mine, 0)) < 3 then
      raise exception 'the mirror is for the members outside the top 3' using errcode = 'FT049';
    end if;
  end if;
  if p_kind = 'chrono' then
    if p_mark is null or not mark_in_range(p_event, p_mark) then
      raise exception 'a chrono needs a plausible mark of the discipline' using errcode = 'FT055';
    end if;
  elsif p_mark is not null then
    raise exception 'only a chrono has a mark' using errcode = 'FT055';
  end if;
  if p_kind = 'cocorico' and not private.cocorico_allowed(p_event) then
    raise exception 'the cocorico is greyed on this event' using errcode = 'FT056';
  end if;
  select kind, target_id, mark into v_on_event, v_target, v_mark from league_joker_plays
  where league_id = p_league and user_id = v_uid and event_id = p_event;
  if v_on_event = p_kind and v_target is not distinct from p_target
     and v_mark is not distinct from p_mark then
    return;
  end if;
  if v_on_event = 'spy' then
    raise exception 'the spy is spent' using errcode = 'FT046';
  end if;
  delete from league_joker_plays
  where league_id = p_league and user_id = v_uid and event_id = p_event;
  insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, mark)
  values (p_league, v_uid, p_event, p_kind, p_target, p_mark);
end $$;
revoke execute on function play_league_joker(uuid, uuid, text, uuid, numeric) from public, anon;
grant execute on function play_league_joker(uuid, uuid, text, uuid, numeric) to authenticated;
