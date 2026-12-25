-- #2550: the 11 rules of the calculation have their bounds in the database too, like the values of
-- the jokers (20261225151311_joker_values.sql): admin_set_scale(), admin_set_scoring_rule(),
-- admin_correct_scale() and the undo of a scale line all write through
-- private.write_scoring_rule(), which turns a value out of its bounds into 22023.
-- The same bounds in the app: BOUNDS, src/domain/scale.ts. `step` is the smallest difference
-- allowed (its `unit`), not one tap on − or +.

alter table scoring_rules drop constraint scoring_rules_bounds_check;

update scoring_rules r set min_value = b.min_value, max_value = b.max_value, step = b.step
from (values
  ('exact_slot',        0,    10,  1),
  ('wrong_place',       0,    5,   1),
  ('perfect_podium',    0,    20,  1),
  ('flair_bonus',       0,    10,  1),
  ('flair_threshold',   0.05, 0.5, 0.01),
  ('flair_min_players', 3,    100, 1),
  ('odds_exact',        0,    5,   1),
  ('odds_one_off',      0,    5,   1),
  ('odds_two_off',      0,    5,   1),
  ('mark_exact',        0,    10,  1),
  ('mark_near',         0,    10,  1)) b(key, min_value, max_value, step)
where r.key = b.key;

alter table scoring_rules
  add constraint scoring_rules_bounds_check check (num_nulls(min_value, max_value, step) in (0, 3)),
  -- Not valid: a value saved out of its bounds before this version stays, and counts, until the
  -- admin changes it. Every new write is checked.
  add constraint scoring_rules_value_check check (
    step is null or (value between min_value and max_value
                     and mod(value - min_value, step) = 0)) not valid;
