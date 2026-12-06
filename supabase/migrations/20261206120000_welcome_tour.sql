-- The welcome tour (#1340): shown once, right after the profile is created. `welcome_tour_seen_at`
-- says when the player left it (« Passer » or a way out of the last card); null means not yet. It
-- lives with the player's private details: read and written by the player only (own rows RLS).
-- The players who already have a profile are never sent to the tour.
alter table player_details add column welcome_tour_seen_at timestamptz;
