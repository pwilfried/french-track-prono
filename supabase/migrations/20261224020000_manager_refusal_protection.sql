-- #2286 (break check v0.63.1, #2277): a player who refused the creator's replacement read « tu
-- gardes ton équipe », yet the creator could invite again at once, and the player had to refuse
-- again and again. Decision of the owner of 23 Dec. 2026: a refusal protects the player until the
-- next matchday of the league locks; then the normal rule applies. The admin keeps the right
-- without condition; an invitation the creator withdrew, or the invitee declined, is no refusal
-- (only the status 'refused' counts: the player's own refusal, or a lineup they validated).
-- Error code, beside those of 20261223160000_manager_replacement_inactive: FT089 the player
-- refused and no matchday locked since.

-- 1. Whether a refusal of p_user still protects them: no matchday of the league locked since.
create function private.manager_refusal_protects(p_league uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from manager_replacements r
    where r.league_id = p_league and r.leaving_id = p_user and r.status = 'refused'
      and not exists (
        select 1 from manager_matchdays m
        where m.league_id = p_league and m.competition_id is not null
          and private.manager_lineup_lock(m.competition_id) > r.answered_at
          and private.manager_lineup_lock(m.competition_id) <= now()))
$$;
revoke execute on function private.manager_refusal_protects(uuid, uuid)
  from public, anon, authenticated;

-- 2. The creator acts for an inactive player who is not protected by a refusal.
create or replace function private.may_replace(p_league uuid, p_leaving uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from manager_members where league_id = p_league and user_id = p_leaving)
     and (auth.uid() = p_leaving
          or is_admin()
          or (exists (select 1 from manager_leagues where id = p_league and owner_id = auth.uid())
              and private.manager_inactive(p_league, p_leaving)
              and not private.manager_refusal_protects(p_league, p_leaving)))
$$;
revoke execute on function private.may_replace(uuid, uuid) from public, anon, authenticated;

-- 3. The creator's invitation tells a refusal apart (FT089) from an active player (FT085).
create or replace function invite_manager_replacement(p_league uuid, p_leaving uuid,
                                                      p_pseudo text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_invitee uuid;
  v_notice timestamptz;
  v_id uuid;
begin
  select * into v_league from manager_leagues where id = p_league for update;
  if v_league.id is not null and auth.uid() is not null and v_league.owner_id = auth.uid()
     and auth.uid() <> p_leaving and not is_admin()
     and exists (select 1 from manager_members where league_id = p_league and user_id = p_leaving)
  then
    if not private.manager_inactive(p_league, p_leaving) then
      raise exception 'the player is active' using errcode = 'FT085';
    end if;
    if private.manager_refusal_protects(p_league, p_leaving) then
      raise exception 'the player refused' using errcode = 'FT089';
    end if;
  end if;
  if v_league.id is null or not private.may_replace(p_league, p_leaving) then
    raise exception 'no right on this place' using errcode = '42501';
  end if;
  if v_league.mercato_opened_at is null then
    raise exception 'mercato not open: leave instead' using errcode = 'FT079';
  end if;
  if exists (select 1 from manager_honours where league_id = p_league) then
    raise exception 'season over' using errcode = 'FT083';
  end if;
  select id into v_invitee from profiles
  where lower(pseudo) = lower(btrim(coalesce(p_pseudo, ''))) and blocked_at is null;
  if v_invitee is null then
    raise exception 'no such player' using errcode = 'FT081';
  end if;
  if exists (select 1 from manager_members where league_id = p_league and user_id = v_invitee)
  then
    raise exception 'already in the league' using errcode = 'FT080';
  end if;
  perform private.expire_manager_replacements(p_league);
  if exists (select 1 from manager_replacements
             where league_id = p_league and leaving_id = p_leaving and status = 'pending') then
    raise exception 'an invitation is pending' using errcode = 'FT082';
  end if;
  -- The player who asks to go, or the admin, needs no notice; the creator does.
  if auth.uid() <> p_leaving and not is_admin() then
    v_notice := now() + private.manager_replacement_notice();
  end if;
  insert into manager_replacements (league_id, leaving_id, invitee_id, invited_by, notice_until,
                                    expires_at)
  values (p_league, p_leaving, v_invitee, auth.uid(), v_notice,
          coalesce(v_notice, now()) + interval '48 hours')
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function invite_manager_replacement(uuid, uuid, text) from public, anon;
grant execute on function invite_manager_replacement(uuid, uuid, text) to authenticated;
