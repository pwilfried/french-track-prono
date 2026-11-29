-- #1247 (v0.34): two new jokers of the prediction leagues, « Sabotage » and « Miroir » (mock-up
-- « Nouveaux jokers » validated by the owner on 29 Nov 2026). The common rules do not change: one
-- card per event and per league, each card once in the league, secret until the lock, never in the
-- general ranking. Their points are computed in the league (src/domain/league-jokers.ts,
-- `leaguePoints`), never here.
--
-- - « Sabotage »: aimed at another member present in the league; their points on the event are
--   halved. A member takes one sabotage per event, the first put down (`played_at`); the next ones,
--   and one aimed at a member gone at the lock, miss and go back to the hand of their author once
--   the event is locked. Nobody else sees who sabotaged before the points of the event exist.
-- - « Miroir »: only for a member outside the top 3 of the league when they put it down (at least
--   three other members present have more points; the points counted like `admin_league_members`,
--   the jokers of the lines included). They score the points of the leader at the lock, plus 5.
--
-- A league created from now on receives them (they are active in the catalogue); a league already
-- there keeps the jokers it received (rule of 22 Nov 2026).
--
-- Error codes, besides those of 20261122130000: FT048 a sabotage without a valid target (none,
-- oneself, or not a member present); FT049 the mirror played from the top 3.

insert into jokers (game, kind, position) values
  ('predictions', 'sabotage', 6),
  ('predictions', 'mirror', 7);

-- The target of a sabotage. A missed sabotage stays (its moment tells it) and the card goes back
-- to the hand: the same card can then be played again elsewhere, so a sabotage is no longer
-- unique per league; the other jokers still are.
alter table league_joker_plays
  add column target_id uuid,
  add constraint league_joker_plays_target_fkey foreign key (league_id, target_id)
    references league_memberships (league_id, user_id) on delete cascade,
  add constraint league_joker_plays_target_check
    check ((kind = 'sabotage') = (target_id is not null) and target_id is distinct from user_id);
alter table league_joker_plays drop constraint league_joker_plays_pkey;
create unique index league_joker_plays_once on league_joker_plays (league_id, user_id, kind)
  where kind <> 'sabotage';

-- True when the member was in the league at `p_at` (#1202): arrived before, not gone, not away.
create function private.league_member_at(p_league uuid, p_user uuid, p_at timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_memberships m
                 where m.league_id = p_league and m.user_id = p_user and m.joined_at <= p_at
                   and (m.left_at is null or m.left_at > p_at))
     and not exists (select 1 from league_member_absences a
                     where a.league_id = p_league and a.user_id = p_user
                       and p_at >= a.left_at and p_at < a.back_at)
$$;
revoke execute on function private.league_member_at(uuid, uuid, timestamptz)
  from public, anon, authenticated;

-- True when a sabotage missed, once its event is locked: another member's sabotage on the same
-- target was put down first, or the target was not in the league at the lock. Same rule as
-- `sabotageOutcomes` in src/domain/league-jokers.ts.
create function private.sabotage_missed(p_league uuid, p_user uuid, p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.lock_at <= now()
       and (not private.league_member_at(p.league_id, p.target_id, e.lock_at)
            or exists (select 1 from league_joker_plays o
                       where o.league_id = p.league_id and o.event_id = p.event_id
                         and o.kind = 'sabotage' and o.target_id = p.target_id
                         and o.user_id <> p.user_id
                         and (o.played_at, o.user_id) < (p.played_at, p.user_id)))
    from league_joker_plays p join events e on e.id = p.event_id
    where p.league_id = p_league and p.user_id = p_user and p.event_id = p_event
      and p.kind = 'sabotage'), false)
$$;
revoke execute on function private.sabotage_missed(uuid, uuid, uuid)
  from public, anon, authenticated;

-- The points of each member present in a league, counted like `admin_league_members`: predictions
-- added to the league, on events locked after they joined, the joker of each line included.
create function private.league_member_points(p_league uuid)
returns table (user_id uuid, points bigint)
language sql stable security definer set search_path = public as $$
  select m.user_id,
         coalesce(sum(coalesce((s.detail -> 'jokers' ->> jp.kind)::int, s.points)) filter (
           where e.lock_at >= m.joined_at
             and exists (select 1 from league_predictions lp
                         where lp.league_id = m.league_id and lp.user_id = m.user_id
                           and lp.event_id = s.event_id)), 0)::bigint
  from league_members m
  left join league_competitions lc on lc.league_id = m.league_id
  left join score_events s on s.user_id = m.user_id and s.competition_id = lc.competition_id
                           and s.event_id is not null
  left join events e on e.id = s.event_id
  left join league_joker_plays jp on jp.league_id = m.league_id and jp.user_id = m.user_id
                                 and jp.event_id = s.event_id
  where m.league_id = p_league
  group by m.user_id
$$;
revoke execute on function private.league_member_points(uuid) from public, anon, authenticated;

-- The others see a joker once the event is locked, a sabotage (who sabotaged whom) only once the
-- points of the event exist.
drop policy read_own_or_locked on league_joker_plays;
create policy read_own_or_locked on league_joker_plays for select to authenticated
  using (user_id = auth.uid()
         or (is_league_member(league_id) and not private.event_open(event_id)
             and (kind <> 'sabotage'
                  or exists (select 1 from score_events s where s.event_id = league_joker_plays.event_id)))
         or is_admin());

-- The jokers played in a league that the signed-in player may see (the rule of the policy above),
-- each sabotage with whether it missed (back in the hand).
create function league_joker_plays_of(p_league uuid)
returns table (user_id uuid, event_id uuid, kind text, target_id uuid, played_at timestamptz,
               missed boolean)
language sql stable security definer set search_path = public as $$
  select jp.user_id, jp.event_id, jp.kind, jp.target_id, jp.played_at,
         jp.kind = 'sabotage' and private.sabotage_missed(jp.league_id, jp.user_id, jp.event_id)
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
-- `p_target` is the member aimed at by a sabotage. A joker already on the event is replaced
-- (a sabotage aimed again is put down again: it takes its place in the order), except the spy.
drop function play_league_joker(uuid, uuid, text);
create function play_league_joker(p_league uuid, p_event uuid, p_kind text,
                                  p_target uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_on_event text;
  v_target uuid;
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
                  and not (kind = 'sabotage'
                           and private.sabotage_missed(league_id, user_id, event_id))) then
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
  select kind, target_id into v_on_event, v_target from league_joker_plays
  where league_id = p_league and user_id = v_uid and event_id = p_event;
  if v_on_event = p_kind and v_target is not distinct from p_target then
    return;
  end if;
  if v_on_event = 'spy' then
    raise exception 'the spy is spent' using errcode = 'FT046';
  end if;
  delete from league_joker_plays
  where league_id = p_league and user_id = v_uid and event_id = p_event;
  insert into league_joker_plays (league_id, user_id, event_id, kind, target_id)
  values (p_league, v_uid, p_event, p_kind, p_target);
end $$;
revoke execute on function play_league_joker(uuid, uuid, text, uuid) from public, anon;
grant execute on function play_league_joker(uuid, uuid, text, uuid) to authenticated;
