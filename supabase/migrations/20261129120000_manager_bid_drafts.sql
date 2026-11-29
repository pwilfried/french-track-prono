-- French Track Manager (#1167, decisions of the owner of 23 Nov. 2026): a draft of bids before the
-- mercato opens.
--   Draft     between joining the league and the end of round 1, a participant adds, changes and
--             withdraws lines of their draft (place_manager_draft, withdraw_manager_draft), with
--             the checks of a bid: in the catalogue, not won, at least the price, within the
--             budget (the draft lines together).
--   Secret    like the bids: a participant reads their own lines only (RLS).
--   Opening   the draft stays a draft. During round 1, validate_manager_draft places each line as
--             a bid of round 1 (place_manager_bid, in the order of the draft); a line no longer
--             valid is set aside and returned with why; then the draft is emptied.
--   Lost      the close of a round (a row in manager_rounds) deletes every draft of the league:
--             a draft never validated does not count.
-- The same rules are in src/application/manager-drafts.ts and the in-memory fake.
-- Error codes: FT054 the draft is closed (round 1 is over or the mercato is closed); otherwise those
-- of place_manager_bid (42501, P0002, FT019, FT017, FT018) and of private.lock_manager_bidder
-- (FT016, FT020, FT044, FT052).

create table manager_drafts (
  league_id  uuid not null,
  user_id    uuid not null,
  athlete_id uuid not null references athletes(id) on delete cascade,
  amount     int not null check (amount > 0),
  -- Moves with every change: the lines become bids in this order.
  drafted_at timestamptz not null default clock_timestamp(),
  primary key (league_id, user_id, athlete_id),
  foreign key (league_id, user_id) references manager_members (league_id, user_id) on delete cascade
);

alter table manager_drafts enable row level security;
create policy read_own on manager_drafts for select to authenticated
  using (user_id = auth.uid());
revoke insert, update, delete, truncate on manager_drafts from anon, authenticated;

-- Checks that the caller takes part in the league and its draft is open: before the opening of the
-- mercato, or during its round 1 as a bidder (lock_manager_bidder). Locks the caller's membership.
create function private.lock_manager_drafter(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  perform 1 from manager_members
  where league_id = p_league and user_id = auth.uid() for update;
  if not found then
    raise exception 'only a participant drafts' using errcode = '42501';
  end if;
  select * into v_league from manager_leagues where id = p_league;
  if v_league.mercato_opened_at is null or v_league.mercato_opened_at > now() then
    return;
  end if;
  if v_league.mercato_closed_at is not null
     or coalesce((select o.round from private.manager_open_round(p_league) o), 0) <> 1 then
    raise exception 'draft closed' using errcode = 'FT054';
  end if;
  perform private.lock_manager_bidder(p_league);
end $$;
revoke execute on function private.lock_manager_drafter(uuid) from public, anon, authenticated;

-- Adds a line to the caller's draft, or changes it.
create function place_manager_draft(p_league uuid, p_athlete uuid, p_amount int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_price int;
  v_budget int;
  v_others int;
begin
  perform private.lock_manager_drafter(p_league);
  select price into v_price from manager_catalogue(p_league) where athlete_id = p_athlete;
  if v_price is null then
    raise exception 'athlete not in the catalogue' using errcode = 'P0002';
  end if;
  if exists (select 1 from manager_awards where league_id = p_league and athlete_id = p_athlete) then
    raise exception 'athlete already won' using errcode = 'FT019';
  end if;
  if p_amount is null or p_amount < v_price then
    raise exception 'a bid is at least the reference price' using errcode = 'FT017';
  end if;
  select (rules ->> 'budget')::numeric::int into v_budget from manager_leagues where id = p_league;
  select coalesce(sum(amount), 0) into v_others from manager_drafts
  where league_id = p_league and user_id = auth.uid() and athlete_id <> p_athlete;
  if private.manager_spent(p_league, auth.uid()) + v_others + p_amount > v_budget then
    raise exception 'over the budget' using errcode = 'FT018';
  end if;
  insert into manager_drafts (league_id, user_id, athlete_id, amount)
  values (p_league, auth.uid(), p_athlete, p_amount)
  on conflict (league_id, user_id, athlete_id)
  do update set amount = excluded.amount, drafted_at = clock_timestamp();
end $$;
revoke execute on function place_manager_draft(uuid, uuid, int) from public, anon;
grant execute on function place_manager_draft(uuid, uuid, int) to authenticated;

-- Withdraws a line of the caller's draft.
create function withdraw_manager_draft(p_league uuid, p_athlete uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.lock_manager_drafter(p_league);
  delete from manager_drafts
  where league_id = p_league and user_id = auth.uid() and athlete_id = p_athlete;
end $$;
revoke execute on function withdraw_manager_draft(uuid, uuid) from public, anon;
grant execute on function withdraw_manager_draft(uuid, uuid) to authenticated;

-- « Valider mon brouillon »: during round 1, each line of the caller's draft becomes a bid, in the
-- order of the draft; the lines refused are returned with why (not_in_catalogue, taken,
-- below_price, over_budget) and the others placed. The draft is then empty.
create function validate_manager_draft(p_league uuid)
returns table (draft_athlete uuid, refusal text)
language plpgsql security definer set search_path = public as $$
declare v_line manager_drafts;
begin
  perform private.lock_manager_drafter(p_league);
  if (select l.mercato_opened_at is null or l.mercato_opened_at > now()
      from manager_leagues l where l.id = p_league) then
    raise exception 'mercato not open' using errcode = 'FT016';
  end if;
  for v_line in
    select * from manager_drafts d
    where d.league_id = p_league and d.user_id = auth.uid()
    order by d.drafted_at
  loop
    begin
      perform place_manager_bid(p_league, v_line.athlete_id, v_line.amount);
    exception
      when sqlstate 'P0002' then
        draft_athlete := v_line.athlete_id; refusal := 'not_in_catalogue'; return next;
      when sqlstate 'FT019' then
        draft_athlete := v_line.athlete_id; refusal := 'taken'; return next;
      when sqlstate 'FT017' then
        draft_athlete := v_line.athlete_id; refusal := 'below_price'; return next;
      when sqlstate 'FT018' then
        draft_athlete := v_line.athlete_id; refusal := 'over_budget'; return next;
    end;
  end loop;
  delete from manager_drafts d where d.league_id = p_league and d.user_id = auth.uid();
end $$;
revoke execute on function validate_manager_draft(uuid) from public, anon;
grant execute on function validate_manager_draft(uuid) to authenticated;

-- The close of a round, whichever it is, ends the drafts of the league: a draft never validated
-- does not count.
create function private.drop_manager_drafts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from manager_drafts where league_id = new.league_id;
  return new;
end $$;
revoke execute on function private.drop_manager_drafts() from public, anon, authenticated;
create trigger drop_manager_drafts after insert on manager_rounds
  for each row execute function private.drop_manager_drafts();
