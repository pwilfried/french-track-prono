-- #2377: the values of the Manager jokers (Capitaine ×2, Record perso ×2, Faux départ -50 %, Avantage
-- terrain +5 %) are rules of the scale, like those of the prediction jokers (20261225151311): set by
-- the admin within their bounds (22023), kept in scale_versions and in the history, and counted for
-- a matchday as they were at the first lock of its competition (competition_scale(), #1309).
-- « Banc élargi », « Coaching », « Scout » and « Transfert express » have no value. The same bounds
-- in the app: JOKER_SETTINGS, src/domain/joker-values.ts.
-- The competitions already locked take these first values, the ones they were played with.

insert into scoring_rules (key, value, min_value, max_value, step, description) values
  ('joker_captain',        2,  1.5, 3,  0.5, 'Joker Capitaine : points du titulaire multipliés par'),
  ('joker_personal_best',  2,  1.5, 3,  0.5, 'Joker Record perso : points du titulaire multipliés par'),
  ('joker_false_start',    50, 25,  75, 5,   'Joker Faux départ : pourcentage des points retiré'),
  ('joker_home_advantage', 5,  1,   15, 1,   'Joker Avantage terrain : pourcentage du total ajouté');
