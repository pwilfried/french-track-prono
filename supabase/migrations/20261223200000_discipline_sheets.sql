-- #1352: a beginner-friendly sheet per discipline. Two plain texts on the discipline (what it is,
-- a prediction tip) and its records (world, France) per sex, with the date they were updated.
-- Read by everyone; written by an admin of the app only, through the two functions below, each
-- with a line in the admin log. The texts below are a first draft, reviewed by Prince in preprod.
-- Error codes: 42501 not an admin, 22023 invalid argument, FT003 unknown discipline.

-- 1. The texts. Plain text, one paragraph, bounded; null when not written.
alter table disciplines
  add column description text
    check (char_length(description) between 1 and 400 and description !~ '[[:cntrl:]]'),
  add column tip text
    check (char_length(tip) between 1 and 300 and tip !~ '[[:cntrl:]]');

-- 2. The records. A mark in the unit of the discipline (seconds, metres, points), its holder
-- (name, and country for a world record) and its year; updated_on says when it was last checked.
create table discipline_records (
  discipline text not null references disciplines(name) on update cascade on delete cascade,
  gender     char(1) not null check (gender in ('F', 'M', 'X')),
  scope      text not null check (scope in ('world', 'france')),
  mark       numeric not null check (mark > 0),
  holder     text not null
    check (char_length(holder) between 2 and 80 and holder !~ '[[:cntrl:]]'),
  year       smallint not null check (year between 1900 and 2100),
  updated_on date not null default current_date,
  primary key (discipline, gender, scope)
);
alter table discipline_records enable row level security;
create policy read_all on discipline_records for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on discipline_records from anon, authenticated;
grant select on discipline_records to anon, authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices', 'set_club_min_players',
                    'edit_discipline_sheet',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- 3. The admin writes the two texts of a discipline. Spaces are tidied; an empty text clears it.
create function admin_set_discipline_sheet(p_discipline text, p_description text, p_tip text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_description text := nullif(regexp_replace(trim(coalesce(p_description, '')), '\s+', ' ', 'g'), '');
  v_tip text := nullif(regexp_replace(trim(coalesce(p_tip, '')), '\s+', ' ', 'g'), '');
begin
  if not is_admin() then
    raise exception 'only an admin edits a discipline sheet' using errcode = '42501';
  end if;
  if char_length(v_description) > 400 or char_length(v_tip) > 300 then
    raise exception 'text too long' using errcode = '22023';
  end if;
  update disciplines set description = v_description, tip = v_tip where name = p_discipline;
  if not found then
    raise exception 'unknown discipline' using errcode = 'FT003';
  end if;
  perform private.log_admin_action('edit_discipline_sheet', null,
    jsonb_build_object('discipline', p_discipline, 'description', v_description, 'tip', v_tip));
end $$;

revoke execute on function admin_set_discipline_sheet(text, text, text) from public, anon;
grant execute on function admin_set_discipline_sheet(text, text, text) to authenticated;

-- 4. The admin sets a record (dated today), or removes it with a null mark.
create function admin_set_discipline_record(
  p_discipline text, p_gender text, p_scope text, p_mark numeric, p_holder text, p_year int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_holder text := regexp_replace(trim(coalesce(p_holder, '')), '\s+', ' ', 'g');
begin
  if not is_admin() then
    raise exception 'only an admin edits a record' using errcode = '42501';
  end if;
  if not exists (select 1 from disciplines where name = p_discipline) then
    raise exception 'unknown discipline' using errcode = 'FT003';
  end if;
  if coalesce(p_gender, '') not in ('F', 'M', 'X') or coalesce(p_scope, '') not in ('world', 'france') then
    raise exception 'invalid record' using errcode = '22023';
  end if;
  if p_mark is null then
    delete from discipline_records
    where discipline = p_discipline and gender = p_gender and scope = p_scope;
  else
    if p_mark <= 0 or char_length(v_holder) not between 2 and 80 or v_holder ~ '[[:cntrl:]]'
       or p_year is null or p_year not between 1900 and 2100 then
      raise exception 'invalid record' using errcode = '22023';
    end if;
    insert into discipline_records (discipline, gender, scope, mark, holder, year, updated_on)
    values (p_discipline, p_gender, p_scope, p_mark, v_holder, p_year, current_date)
    on conflict (discipline, gender, scope) do update
      set mark = excluded.mark, holder = excluded.holder, year = excluded.year,
          updated_on = excluded.updated_on;
  end if;
  perform private.log_admin_action('edit_discipline_sheet', null,
    jsonb_build_object('discipline', p_discipline, 'gender', p_gender, 'scope', p_scope,
                       'mark', p_mark, 'holder', nullif(v_holder, ''), 'year', p_year));
end $$;

revoke execute on function admin_set_discipline_record(text, text, text, numeric, text, int)
  from public, anon;
grant execute on function admin_set_discipline_record(text, text, text, numeric, text, int)
  to authenticated;

-- 5. A first draft of the texts (#1352), reviewed by Prince in preprod. The records are typed by
-- the admins, with their date: none is written here.
update disciplines as d set description = t.description, tip = t.tip
from (values
  ('50 m',
   'Le sprint le plus court, couru en salle sur une ligne droite. Ça dure à peine plus de 5 secondes : tout se joue au départ, et un seul faux départ suffit pour être éliminé.',
   'Sur une course aussi courte, la réaction au départ compte autant que la vitesse. Vise le podium plutôt que l''ordre exact : un athlète du podium mal placé rapporte quand même des points.'),
  ('60 m',
   'Le sprint de la saison en salle : une ligne droite de 60 mètres, courue en 6 à 7 secondes par les meilleurs. Un seul faux départ suffit pour être éliminé.',
   'Les écarts se comptent en centièmes. Prends les trois meilleurs temps de la saison et ne passe pas des heures sur l''ordre : un athlète du podium mal placé rapporte quand même des points.'),
  ('100 m',
   'Une ligne droite de 100 mètres, sans virage. Les meilleurs la courent en 10 à 11 secondes, et un seul faux départ suffit pour être éliminé.',
   'Le podium se joue souvent en quelques centièmes. Prends les trois meilleurs temps de la saison et ne passe pas des heures sur l''ordre : un athlète du podium mal placé rapporte quand même des points.'),
  ('150 m',
   'Une course rare, entre le 100 m et le 200 m : un départ dans le virage, puis la ligne droite. Il faut la vitesse d''un sprinteur de 100 m et un peu de la résistance d''un sprinteur de 200 m.',
   'Peu d''athlètes la courent : regarde aussi leurs temps sur 100 m et sur 200 m.'),
  ('200 m',
   'Un demi-tour de piste : un virage, puis la ligne droite. Les départs sont décalés pour que chacun coure la même distance dans son couloir.',
   'À cause des départs décalés, on ne voit qui mène qu''à l''entrée de la ligne droite. Fie-toi aux meilleurs temps de la saison.'),
  ('300 m',
   'Trois quarts de tour de piste, avec deux virages. Une course rare, courue surtout en début de saison par les spécialistes du 200 m et du 400 m.',
   'Peu d''athlètes la courent souvent : leur niveau sur 400 m en dit plus que leurs temps sur 300 m.'),
  ('400 m',
   'Un tour de piste complet, chacun dans son couloir. C''est un sprint long : à fond du début à la fin, et les 100 derniers mètres font très mal.',
   'Le plus rapide au départ n''est pas toujours celui qui tient la fin. Entre deux athlètes proches, prends le plus régulier.'),
  ('60 m haies',
   'Le sprint avec haies de la saison en salle : 5 haies sur une ligne droite de 60 mètres. Toucher une haie n''élimine pas, mais chaque choc coûte des centièmes.',
   'Course très courte et très technique : une faute sur une haie suffit pour sortir du podium. Prends les plus réguliers de la saison.'),
  ('100 m haies',
   'Le sprint avec haies des femmes : 10 haies de 84 cm sur une ligne droite de 100 mètres. Faire tomber une haie n''élimine pas, mais chaque choc fait perdre du temps.',
   'Une seule faute peut coûter le podium à la favorite. Mise sur les plus régulières de la saison plutôt que sur un seul temps très rapide.'),
  ('110 m haies',
   'Le sprint avec haies des hommes : 10 haies de 1,07 m sur une ligne droite de 110 mètres. Les meilleurs font trois foulées entre deux haies.',
   'Une seule faute peut coûter le podium au favori. Mise sur les plus réguliers de la saison plutôt que sur un seul temps très rapide.'),
  ('400 m haies',
   'Un tour de piste complet avec 10 haies. Il faut les enjamber sans casser sa course, et c''est dans la dernière ligne droite que les jambes lâchent.',
   'Le meilleur temps de la saison ne suffit pas : la fin de course rebat les cartes. Entre deux athlètes proches, prends le plus régulier.'),
  ('800 m',
   'Deux tours de piste. Chacun part dans son couloir, puis tout le monde se rabat à la corde après le premier virage. Ça se court presque à fond, et les places se jouent dans la dernière ligne droite.',
   'Les courses tactiques sont fréquentes : un coureur enfermé à la corde peut perdre le podium. Les meilleurs temps de la saison restent le bon point de départ.'),
  ('1000 m',
   'Deux tours et demi de piste, une distance rare, courue surtout en salle ou en meeting. Il faut la vitesse du 800 m et l''endurance du 1500 m.',
   'Peu d''athlètes la courent : regarde aussi leurs temps sur 800 m et sur 1500 m.'),
  ('1500 m',
   'Trois tours et trois quarts de piste. Le peloton reste souvent groupé, puis tout s''accélère dans le dernier tour : c''est là que la course se décide.',
   'Le dernier tour décide souvent : un athlète qui finit vite vaut mieux qu''un athlète qui a fait son meilleur temps sur une course menée à fond.'),
  ('Mile',
   'Le mile anglais : 1609 mètres, un peu plus de quatre tours de piste. Une course de grande tradition, proche du 1500 m.',
   'Les meilleurs sur 1500 m sont souvent les meilleurs sur le mile : regarde aussi leurs temps sur 1500 m.'),
  ('2000 m',
   'Cinq tours de piste, une distance rare courue surtout en meeting. Elle demande l''endurance d''un coureur de 3000 m et la vitesse d''un coureur de 1500 m.',
   'Peu d''athlètes la courent : regarde aussi leurs temps sur 1500 m et sur 3000 m.'),
  ('3000 m',
   'Une course de fond de 3000 mètres, sept tours et demi d''une piste de 400 mètres. Le rythme monte peu à peu, et le dernier tour décide souvent.',
   'Prends ceux qui finissent vite, pas seulement ceux qui ont le meilleur temps de la saison.'),
  ('3000 m steeple',
   'Sept tours et demi de piste avec des barrières qui ne tombent pas et, à chaque tour, une rivière à franchir : 28 barrières et 7 rivières en tout. La technique compte autant que l''endurance.',
   'Une chute ou un mauvais saut dans la rivière arrive vite. Entre deux athlètes proches, prends le plus régulier.'),
  ('5000 m',
   'Douze tours et demi de piste. Le peloton reste souvent groupé longtemps, puis les attaques arrivent dans les derniers tours.',
   'Une course lente finit au sprint : un athlète rapide sur 1500 m a alors l''avantage.'),
  ('10 000 m',
   'Vingt-cinq tours de piste, la plus longue course sur piste des grands championnats. Près d''une demi-heure d''effort, où chaque tour compte.',
   'Sur une course aussi longue, la forme du jour compte beaucoup : regarde les résultats récents, pas seulement le meilleur temps.'),
  ('Marathon',
   '42,195 kilomètres sur route, en ville. Les meilleurs le courent en un peu plus de deux heures, et c''est souvent après le 30e kilomètre que tout se joue.',
   'La chaleur et le parcours changent tout : un record personnel sur un parcours rapide ne garantit rien en championnat.'),
  ('Relais 4x100 m',
   'Quatre coureurs font chacun environ 100 mètres et se passent un témoin dans une zone de 30 mètres. Un témoin qui tombe, ou passé hors de la zone, et l''équipe est éliminée.',
   'Les équipes les plus rapides sur le papier ratent parfois leurs passages. Une équipe régulière vaut souvent mieux qu''une équipe de stars.'),
  ('Relais 4x400 m',
   'Quatre coureurs font chacun un tour de piste et se passent un témoin. Après le premier virage du deuxième relayeur, tout le monde se rabat à la corde.',
   'L''équipe qui a le meilleur dernier relayeur remonte souvent des places dans la dernière ligne droite.'),
  ('Relais mixte 4x100 m',
   'Deux hommes et deux femmes font chacun environ 100 mètres, dans l''ordre choisi par l''équipe, et se passent un témoin dans une zone de 30 mètres.',
   'Les passages de témoin décident souvent : une équipe régulière vaut mieux qu''une équipe de stars.'),
  ('Relais mixte 4x400 m',
   'Deux hommes et deux femmes font chacun un tour de piste, dans l''ordre choisi par l''équipe. Les écarts changent sans cesse : un homme peut rattraper une femme partie devant lui.',
   'Les équipes ne placent pas leurs coureurs dans le même ordre : le classement à mi-course ne veut rien dire. Fie-toi au niveau de l''équipe entière.'),
  ('Saut en longueur',
   'Une course d''élan, une impulsion sur la planche, et on saute le plus loin possible dans le sable. Si le pied dépasse la planche, le saut ne compte pas. Chacun a 3 à 6 essais, le meilleur compte.',
   'Les sauts mordus sont fréquents : un athlète régulier passe souvent devant un athlète capable d''un très grand saut.'),
  ('Triple saut',
   'Une course d''élan, puis trois appuis enchaînés : un cloche-pied, une foulée et un saut dans le sable. On mesure de la planche jusqu''à la marque la plus proche dans le sable.',
   'Peu de sauts sont parfaits : prends les athlètes réguliers, avec plusieurs bons sauts dans la saison.'),
  ('Saut en hauteur',
   'Une course en courbe, puis on passe au-dessus d''une barre, sur le dos, sans la faire tomber. La barre monte à chaque tour ; trois échecs de suite et c''est fini.',
   'En cas d''égalité, le nombre d''échecs départage : l''athlète qui passe chaque barre du premier coup a l''avantage.'),
  ('Saut à la perche',
   'Une course d''élan avec une longue perche, que l''on plante dans un butoir pour se hisser au-dessus d''une barre. La barre monte à chaque tour ; trois échecs de suite et c''est fini.',
   'En cas d''égalité, le nombre d''échecs départage : l''athlète qui passe chaque barre du premier coup a l''avantage.'),
  ('Lancer du poids',
   'On lance une boule de métal (7,26 kg chez les hommes, 4 kg chez les femmes) depuis un cercle, sans en sortir. Chacun a 3 à 6 essais, le meilleur compte.',
   'Les meilleurs lanceurs sont très réguliers : les marques de la saison donnent une bonne idée du podium.'),
  ('Lancer du disque',
   'On lance un disque (2 kg chez les hommes, 1 kg chez les femmes) en tournant sur soi, depuis un cercle entouré d''une cage. Chacun a 3 à 6 essais, le meilleur compte.',
   'Le vent change beaucoup les distances : ne te fie pas qu''au meilleur lancer de la saison.'),
  ('Lancer du marteau',
   'Une boule de métal (7,26 kg chez les hommes, 4 kg chez les femmes) au bout d''un câble, lancée après plusieurs tours sur soi, depuis un cercle entouré d''une cage. Chacun a 3 à 6 essais, le meilleur compte.',
   'Beaucoup de lancers sont mordus ou sortent du secteur : un athlète régulier passe souvent devant.'),
  ('Javelot',
   'Une course d''élan, puis on lance le javelot (800 g chez les hommes, 600 g chez les femmes). La pointe doit toucher le sol en premier, sinon le lancer ne compte pas.',
   'Les très grands lancers sont rares : regarde la régularité sur la saison, pas seulement le meilleur lancer.'),
  ('Heptathlon',
   'Sept épreuves en deux jours : courses, sauts et lancers. Chaque performance rapporte des points, et c''est le total qui compte. Dehors, c''est l''épreuve des femmes ; en salle, celle des hommes.',
   'Les points s''accumulent sur deux jours : un athlète fort partout bat souvent un athlète très fort dans une seule épreuve.'),
  ('Décathlon',
   'Dix épreuves en deux jours : courses, sauts et lancers. Chaque performance rapporte des points, et c''est le total qui compte.',
   'Une seule épreuve ratée (trois barres manquées à la perche, par exemple) peut ruiner le total : prends les plus réguliers.'),
  ('Pentathlon',
   'Cinq épreuves en une journée, en salle : courses, sauts et lancer du poids. Chaque performance rapporte des points, et c''est le total qui compte.',
   'Un athlète fort partout bat souvent un athlète très fort dans une seule épreuve.')
) as t(name, description, tip)
where d.name = t.name;
