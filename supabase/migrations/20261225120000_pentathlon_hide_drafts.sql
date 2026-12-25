-- The published pentathlon of a draft competition stays hidden (#2505, found by the break check of
-- v0.68, #2347): the policy looked at the publication of the pentathlon only. As for
-- national_team_games, the competitions a player reads are filtered by their own policy.
-- The policy of bonus_questions reads pentathlons with the rights of the caller, so it follows.
alter policy read_published on pentathlons
  using (published_at is not null
         and exists (select 1 from competitions c where c.id = competition_id));
