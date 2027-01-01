// #203, #502: the sending of the push notifications due, shared by the Edge Function
// `push-notifications` (run every minute by pg_cron) and by `scripts/push-notifications.mjs`
// (by hand). Rules of what is due: the grouped reminders (#681),
// supabase/migrations/20261114060000_reminder_settings.sql, the Manager ones (#836),
// supabase/migrations/20261114070000_manager_reminders.sql, the reactions to a league moment
// (#672): supabase/migrations/20261115040000_moment_reactions.sql, the trash talk and the mercato
// reveal (#1093): supabase/migrations/20261122160000_trash_talk.sql, the trophies won (#1134):
// supabase/migrations/20261123110000_trophy_announcements.sql, « Scout » (#1249):
// supabase/migrations/20261129170000_manager_scout_express_transfer.sql, « Sabotage » (#1262):
// supabase/migrations/20261129180000_league_jokers_feed_and_alert.sql, the new admin of a league
// (#1326): supabase/migrations/20261226191326_league_admin.sql, a podium an athlete left (#3050):
// supabase/migrations/20270101003050_podium_gaps.sql, the admin alert of a final
// without start list or odds (#1284): supabase/migrations/20261130070000_admin_final_alert.sql,
// and for the programme of a
// competition (#659): supabase/migrations/20261113120000_program_alerts.sql.
// Plain JavaScript with no import, so that Deno and Node both load it.
//
// Texts (#1982, « meeting » tone for every family but the admin alert): each notification is a
// moment of an athletics meeting (call room, results board, speaker, lap of honour). A title of at
// most 35 characters, a body of at most 80. An acronym (DNS, NM) always comes with its meaning in
// the title or the body. No emoji (#1851). The player is never gendered. Three or four variants per
// case, picked from a hash of the player and what the notification is about, so that the same
// notification always reads the same. A name too long for the line (pseudo, league, athlete,
// event…) is shortened with « … ». The league name ends the body, after « · », only when the
// player is in more than one league of that game (#1982, replaces #1093): `prediction_leagues` or
// `manager_leagues` on the row of private.reminder_due(), one league when missing.

/** Most characters of a title and of a body, as the phone shows them (graphemes). */
export const TITLE_MAX = 35;
export const BODY_MAX = 80;

const segmenter = new Intl.Segmenter("fr", { granularity: "grapheme" });
/** @param {string} text */
const graphemes = (text) => Array.from(segmenter.segment(text), (s) => s.segment);
/** Length as the eye counts it: an emoji is one character. @param {string} text */
export const lengthOf = (text) => graphemes(text).length;

/** A name the line may shorten. @param {string | number} text */
const name = (text) => ({ name: String(text) });
/** Never shorter than this, « … » included. */
const NAME_MIN = 6;

/** @typedef {string | number | { name: string }} Part */

/**
 * Joins the parts of a line; when it is too long, shortens its longest names first, ending them
 * with « … ».
 * @param {number} max
 * @param {Part[]} parts
 */
function fit(max, parts) {
  const names = parts.map((p) => (typeof p === "object" ? graphemes(p.name) : null));
  const sizes = names.map((n) => n?.length ?? 0);
  const fixed = parts.reduce(
    (n, p) => n + (typeof p === "object" ? 0 : lengthOf(String(p))),
    /** @type {number} */ (0),
  );
  let over = fixed + sizes.reduce((a, b) => a + b, 0) - max;
  while (over > 0) {
    const longest = sizes.indexOf(Math.max(...sizes.filter((_, i) => names[i])));
    if (longest < 0 || sizes[longest] <= NAME_MIN) break;
    sizes[longest] -= 1;
    over -= 1;
  }
  return parts
    .map((p, i) => {
      const n = names[i];
      if (!n) return String(p);
      return sizes[i] >= n.length ? n.join("") : `${n.slice(0, sizes[i] - 1).join("").trimEnd()}…`;
    })
    .join("");
}

/** A value of a line may be several parts (the league suffix, or nothing). */
/** @param {number} max */
const line =
  (max) =>
  /** @param {TemplateStringsArray} strings @param {(Part | Part[])[]} values */
  (strings, ...values) =>
    fit(
      max,
      strings.flatMap((s, i) => (i < values.length ? [s, values[i]].flat() : [s])),
    );
const title = line(TITLE_MAX);
const body = line(BODY_MAX);

/**
 * « · Les Lièvres » at the end of a body, only for a player in more than one league of the game
 * (#1982); nothing otherwise, the room goes to the message.
 * @param {string | null | undefined} league the league name
 * @param {number | null | undefined} leagues how many leagues of that game the player is in
 * @returns {Part[]}
 */
const suffixOf = (league, leagues) => (league && (leagues ?? 1) > 1 ? [" · ", name(league)] : []);

/** FNV-1a: the same text always gives the same number. @param {string} text */
function hashOf(text) {
  let h = 0x811c9dc5;
  for (const char of text) {
    h ^= /** @type {number} */ (char.codePointAt(0));
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** @typedef {{ title: string, body: string }} Text */
/** @typedef {{ variants: Text[], url: string, tag: string }} Variants */

/** One variant, always the same for the same seed. @param {Variants} v @param {string} seed */
const pick = (v, seed) => ({
  ...v.variants[hashOf(seed) % v.variants.length],
  url: v.url,
  tag: v.tag,
});

/** @param {string} t @param {string} b @returns {Text} */
const text = (t, b) => ({ title: t, body: b });

const GENDER = { F: "F", M: "H", X: "mixte" };

/** « 100 m F », « 400 m haies H ». @param {{ discipline: string, gender: string }} event */
const labelOf = (event) =>
  `${event.discipline} ${GENDER[/** @type {"F" | "M" | "X"} */ (event.gender)] ?? ""}`.trim();

/** @param {number} n */
const pts = (n) => (n > 1 ? `${n} pts` : `${n} pt`);

/** « 1er », « 4e ». @param {number} rank */
const ordinal = (rank) => (rank === 1 ? "1er" : `${rank}e`);

/** « 45 min », « 2 h », « 1 h 30 ». @param {number} minutes */
const durationOf = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
};

/** Minutes left before an instant, at least 1. @param {string} iso @param {number} now */
const minutesUntil = (iso, now) => Math.max(1, Math.round((new Date(iso).getTime() - now) / 60_000));

/** « 1 autre », « 3 autres ». @param {number} n */
const others = (n) => `${n} ${n > 1 ? "autres" : "autre"}`;

/**
 * « Pronos oubliés » (#681): every final of the evening locking soon without the player's podium.
 * @param {{ events: { slug: string, discipline: string, gender: string, lock_at: string }[] }} p
 * @param {string} evening
 * @param {number} now
 * @returns {Variants}
 */
function forgottenOf(p, evening, now) {
  const [first] = p.events;
  const d = durationOf(minutesUntil(first.lock_at, now));
  const url = `/epreuves/${first.slug}`;
  const tag = `forgotten-${evening}`;
  if (p.events.length === 1) {
    const e = name(labelOf(first));
    return {
      url,
      tag,
      variants: [
        text(title`Chambre d'appel : ${e}`, body`Verrou dans ${d}. Sans podium, tu restes au vestiaire`),
        text(title`Dernier appel : ${e}`, body`Ton podium est vide, verrou dans ${d}`),
        text(title`Le starter lève le pistolet`, body`${e} : ton podium est vide. Verrou dans ${d}`),
        text(title`Verrou dans ${d}`, body`${e} part sans ton podium. Pose-le avant le coup de feu`),
      ],
    };
  }
  const n = p.events.length;
  const [a, b] = p.events.map((e) => name(labelOf(e)));
  const rest = n > 2 ? ` + ${others(n - 2)}` : "";
  return {
    url,
    tag,
    variants: [
      text(title`Chambre d'appel : ${n} finales`, body`${a}, ${b}${rest}. Premier verrou dans ${d}`),
      text(title`Dernier appel : ${n} podiums vides`, body`${a}, ${b}${rest}. Verrou dans ${d}`),
      text(title`${n} finales sans ton podium`, body`${a}, ${b}${rest}. Premier verrou dans ${d}`),
      text(title`Le starter lève le pistolet`, body`${n} podiums vides : ${a}, ${b}${rest}. Verrou dans ${d}`),
    ],
  };
}

/** « 1 finale », « 3 finales ». @param {number} n */
const finalsOf = (n) => (n > 1 ? `${n} finales` : "1 finale");

/**
 * @typedef {{ points: number, finals: number, rank: number | null, players: number,
 *             league_id?: string | null, league_name?: string | null, league_rank?: number | null,
 *             league_players?: number | null }} Recap
 */

/** Where the results notification leads: the home, which holds « Partager ma soirée » (#2319). */
const RECAP_URL = "/";

/** On the podium of the league or of the competition on the evening, down to this rank. */
const PODIUM = 3;

/** « Médaille d'argent », « Médaille de bronze », for the 2nd and the 3rd. @param {number} rank */
const medalOf = (rank) => (rank === 2 ? "Médaille d'argent" : "Médaille de bronze");

/**
 * « Résultats du soir » in the player's main league (#1156): the points of the evening and the
 * place in the league that evening.
 * @param {Recap} p
 * @param {string} evening
 * @param {number | null | undefined} leagues the player's prediction leagues
 * @returns {Variants}
 */
function leagueRecapOf(p, evening, leagues) {
  const l = suffixOf(p.league_name, leagues);
  const rank = /** @type {number} */ (p.league_rank);
  const points = pts(p.points);
  const r = `${ordinal(rank)} sur ${p.league_players}`;
  const f = finalsOf(p.finals);
  /** @param {Text[]} variants @returns {Variants} */
  const out = (variants) => ({ url: RECAP_URL, tag: `recap-${evening}`, variants });
  if (p.points === 0)
    return out([
      text(title`NM : aucune marque`, body`${r} ce soir, 0 pt sur ${f}, aucun essai mesuré${l}`),
      text(title`0 pt : barre tombée`, body`${r} ce soir, ${f}. Trois barres tombées, revanche${l}`),
      text(title`Faux départ : 0 pt`, body`${r} ce soir, ${f}. Les blocs t'attendent demain${l}`),
      text(title`Mordu à la planche : 0 pt`, body`${r} ce soir. Pied au-delà de la planche, essai nul${l}`),
    ]);
  if (rank === 1)
    return out([
      text(title`À l'affichage : 1er, ${points}`, body`${r} ce soir, ${f}. Le speaker ne cite que toi${l}`),
      text(title`Tour d'honneur : ${points}`, body`${r} ce soir. Personne devant toi dans la ligue${l}`),
      text(title`La plus haute marche : ${points}`, body`${r} ce soir, ${f}. Le drapeau sur les épaules${l}`),
      text(title`En tête au tableau : ${points}`, body`${r} ce soir. Les autres n'ont vu que ton dos${l}`),
    ]);
  if (rank <= PODIUM)
    return out([
      text(title`À l'affichage : ${ordinal(rank)}, ${points}`, body`${r} ce soir, ${f}. Sur le podium, la tête n'est pas loin${l}`),
      text(title`${medalOf(rank)} : ${points}`, body`${r} ce soir. Une marche de plus et c'est l'or${l}`),
      text(title`Sur le podium : ${points}`, body`${r} ce soir, ${f}. L'or au prochain meeting${l}`),
    ]);
  return out([
    text(title`À l'affichage : ${ordinal(rank)}, ${points}`, body`${r} ce soir, ${f}. Les séries, pas encore la finale${l}`),
    text(title`Dans le peloton : ${points}`, body`${r} ce soir. Le groupe de tête est devant${l}`),
    text(title`${points} au compteur`, body`${r} ce soir, ${f}. Le podium au prochain meeting${l}`),
    text(title`Chrono en progrès : ${points}`, body`${r} ce soir. Le groupe de tête accélère, accroche-toi${l}`),
  ]);
}

/**
 * « Résultats du soir » (#681): the points of the evening and the place in the competition, or in
 * the player's main league when they have one that evening (#1156).
 * @param {Recap} p
 * @param {string} evening
 * @param {number | null | undefined} leagues the player's prediction leagues
 * @returns {Variants}
 */
function recapOf(p, evening, leagues) {
  if (p.league_id && p.league_rank) return leagueRecapOf(p, evening, leagues);
  const tag = `recap-${evening}`;
  const points = pts(p.points);
  const finals = finalsOf(p.finals);
  const placed = p.rank
    ? `${ordinal(p.rank)} sur ${p.players}, ${finals}.`
    : p.finals > 1
      ? `${finals} calculées.`
      : "Ta finale est calculée.";
  const board = p.rank ? `${ordinal(p.rank)}, ${points}` : points;
  /** @param {Text[]} variants @returns {Variants} */
  const out = (variants) => ({ url: RECAP_URL, tag, variants });
  if (p.points > 0 && p.rank === 1)
    return out([
      text(title`À l'affichage : ${board}`, body`${placed} Le speaker ne cite que toi ce soir`),
      text(title`Tour d'honneur : ${points}`, body`${placed} Personne devant toi ce soir`),
      text(title`La plus haute marche : ${points}`, body`${placed} Le drapeau sur les épaules`),
      text(title`En tête au tableau : ${points}`, body`${placed} Les autres n'ont vu que ton dos`),
    ]);
  if (p.points > 0 && p.rank && p.rank <= PODIUM)
    return out([
      text(title`À l'affichage : ${board}`, body`${placed} Sur le podium, la tête n'est pas loin`),
      text(title`${medalOf(p.rank)} : ${points}`, body`${placed} Une marche de plus et c'est l'or`),
      text(title`Sur le podium : ${points}`, body`${placed} L'or au prochain meeting`),
    ]);
  if (p.points > 0)
    return out([
      text(title`À l'affichage : ${board}`, body`${placed} Les séries, pas encore la finale`),
      text(title`Dans le peloton : ${points}`, body`${placed} Le groupe de tête n'est pas loin`),
      text(title`${points} au compteur`, body`${placed} Le podium se joue au prochain meeting`),
      text(title`Chrono en progrès : ${points}`, body`${placed} Pas encore de record perso, mais ça vient`),
    ]);
  return out([
    text(title`NM : aucune marque`, body`${placed} 0 pt, aucun essai mesuré`),
    text(title`0 pt : barre tombée`, body`${placed} Trois barres tombées, revanche demain`),
    text(title`Faux départ : 0 pt`, body`${placed} Les blocs t'attendent pour la revanche`),
    text(title`Mordu à la planche : 0 pt`, body`${placed} Pied au-delà de la planche, essai nul`),
  ]);
}

/**
 * The end of a mercato round within 2 h (#836).
 * @param {any} p @param {string} tag @param {number} now @param {number | null | undefined} leagues
 * @returns {Variants}
 */
function mercatoRoundOf(p, tag, now, leagues) {
  const d = durationOf(minutesUntil(p.ends_at, now));
  const l = suffixOf(p.league_name, leagues);
  return {
    url: `/manager/${p.league_id}/catalogue`,
    tag,
    variants: [
      text(title`Mercato : la cloche a sonné`, body`Plus que ${d} pour tes enchères du tour ${p.round}${l}`),
      text(title`Mercato : plus que ${d}`, body`Tour ${p.round}. Après la cloche, le marteau tombe${l}`),
      text(title`Enchères : sprint final`, body`Tour ${p.round} du mercato, fin dans ${d}. Garde tes cibles${l}`),
      text(title`Dernière ligne droite : ${d}`, body`Tour ${p.round} du mercato. Pose tes enchères avant la fin${l}`),
    ],
  };
}

/**
 * The mercato of a league opens (#1437), to every member, with the end of the first round.
 * @param {{ league_id: string, league_name: string, ends_at: string }} p @param {string} tag
 * @param {number | null | undefined} leagues
 * @returns {Variants}
 */
function mercatoOpenOf(p, tag, leagues) {
  const h = clockOf(p.ends_at);
  const l = suffixOf(p.league_name, leagues);
  return {
    url: `/manager/${p.league_id}/catalogue`,
    tag,
    variants: [
      text(title`Les engagements sont ouverts`, body`Mercato, tour 1 jusqu'à ${h}. Recrute tes athlètes${l}`),
      text(title`Mercato : la piste est ouverte`, body`Tour 1 jusqu'à ${h}. Pose tes premières enchères${l}`),
      text(title`Mercato : premier tour lancé`, body`Enchères du tour 1 jusqu'à ${h}. Choisis tes athlètes${l}`),
    ],
  };
}

/**
 * A lineup not validated before the lock of a matchday (#836).
 * @param {any} p @param {string} tag @param {number} now @param {number | null | undefined} leagues
 * @returns {Variants}
 */
function lineupOf(p, tag, now, leagues) {
  const d = durationOf(minutesUntil(p.lock_at, now));
  const c = name(p.competition_name);
  const l = suffixOf(p.league_name, leagues);
  return {
    url: `/manager/${p.league_id}/alignement/${encodeURIComponent(p.competition_slug)}`,
    tag,
    variants: [
      text(title`DNS : ton équipe n'est pas alignée`, body`${c} : pas d'équipe, pas de départ. Verrou dans ${d}${l}`),
      text(title`Chambre d'appel : ${d}`, body`${c} : équipe pas alignée, aligne-la avant le verrou${l}`),
      text(title`Aligne ton équipe : ${d}`, body`${c} : tes athlètes attendent en chambre d'appel${l}`),
      text(title`Tes athlètes attendent le départ`, body`${c} : équipe pas alignée, verrou dans ${d}${l}`),
    ],
  };
}

/** A head-to-head won or lost by this much is a rout (#1093): the winner has 1.5 times more. */
const ROUT_RATIO = 1.5;

/**
 * A head-to-head over (#836): a win, a defeat, a draw; a big gap is a rout (#1093).
 * @param {any} p @param {string} tag @param {number | null | undefined} leagues
 * @returns {Variants}
 */
function duelOverOf(p, tag, leagues) {
  // No pseudo: they left the league since (#2954). As messages.manager.playerLeft in the app.
  const o = name(p.opponent ?? "Joueur parti");
  const l = suffixOf(p.league_name, leagues);
  const score = `${p.my_score}-${p.their_score}`;
  const j = `Journée ${p.round}`;
  const high = Math.max(p.my_score, p.their_score);
  const low = Math.min(p.my_score, p.their_score);
  const rout = high > low && high >= Math.max(1, low) * ROUT_RATIO;
  /** @param {Text[]} variants @returns {Variants} */
  const out = (variants) => ({
    url: `/manager/${p.league_id}/confrontation/${p.round}/${p.home_id}`,
    tag,
    variants,
  });
  if (p.my_score > p.their_score && rout)
    return out([
      text(title`Large victoire ${score}`, body`${j}. Un tour d'avance sur ${o} à l'arrivée${l}`),
      text(title`Un tour d'avance : ${score}`, body`${j}. ${o} est encore dans le virage quand tu finis${l}`),
      text(title`Victoire ${score} contre ${o}`, body`${j}. Un tour d'avance, ${o} cherche encore ses pointes${l}`),
      text(title`Large victoire ${score}`, body`${j}. ${o} n'a vu que ton dossard s'éloigner${l}`),
    ]);
  if (p.my_score > p.their_score)
    return out([
      text(title`Victoire ${score} contre ${o}`, body`${j}. Ton dos, c'est tout ce que ${o} a vu${l}`),
      text(title`Victoire ${score}`, body`${j}. Tu coupes le fil, ${o} dans ton sillage${l}`),
      text(title`Victoire ${score} contre ${o}`, body`${j}. Tu passes la ligne, ${o} est encore dans le virage${l}`),
      text(title`Victoire ${score}`, body`${j}. Tour d'honneur, ${o} applaudit depuis la ligne${l}`),
    ]);
  if (p.my_score < p.their_score && rout)
    return out([
      text(title`Lourde défaite ${score}`, body`${j}. ${o} te prend un tour entier${l}`),
      text(title`Défaite ${score} contre ${o}`, body`${j}. ${o} fait déjà son tour d'honneur à ton arrivée${l}`),
      text(title`Lourde défaite ${score}`, body`${j}. ${o} finit avant ton dernier virage${l}`),
      text(title`Un tour de retard : ${score}`, body`${j}. ${o} te prend un tour sur la piste${l}`),
    ]);
  if (p.my_score < p.their_score)
    return out([
      text(title`Défaite ${score} contre ${o}`, body`${j}. Tu as fait le lièvre, ${o} a fini devant${l}`),
      text(title`Défaite ${score}`, body`${j}. ${o} te passe dans la dernière ligne droite${l}`),
      text(title`Défaite ${score} contre ${o}`, body`${j}. ${o} coupe le fil juste avant toi${l}`),
      text(title`Défaite ${score}`, body`${j}. ${o} prend la corde au dernier virage${l}`),
    ]);
  return out([
    text(title`Ex aequo ${score}`, body`${j}. Même chrono que ${o}, au millième${l}`),
    text(title`Photo-finish : ${score}`, body`${j}. Les juges ne départagent pas ${o} et toi${l}`),
    text(title`Ex aequo ${score} contre ${o}`, body`${j}. Épaule contre épaule sur la ligne${l}`),
    text(title`Égalité ${score}`, body`${j}. ${o} et toi, même temps au tableau${l}`),
  ]);
}

/** « 1 recrue sur 2 », « 3 recrues sur 5 ». @param {number} won @param {number} bids */
const recruitsOf = (won, bids) => `${won} ${won > 1 ? "recrues" : "recrue"} sur ${bids}`;

/**
 * The reveal of a mercato round (#1093), to every participant: how many of the athletes they bid
 * on they got, who took one from them, or the end of the mercato.
 * @param {{ league_id: string, league_name: string, round: number, won: number, bids: number,
 *           last: boolean, lost?: { pseudo: string, athlete: string, diff: number } | null }} p
 * @param {string} tag
 * @param {number | null | undefined} leagues
 * @returns {Variants}
 */
function mercatoRevealOf(p, tag, leagues) {
  const l = suffixOf(p.league_name, leagues);
  const r = p.round;
  const recruits = recruitsOf(p.won, p.bids);
  /** @param {Text[]} variants @returns {Variants} */
  const out = (variants) => ({ url: `/manager/${p.league_id}/tour/${r}`, tag, variants });
  const lost = p.lost;
  const stolen = lost
    ? lost.diff > 0
      ? [
          body`${name(lost.pseudo)} te souffle ${name(lost.athlete)} pour ${lost.diff} cr. de plus${l}`,
          body`${name(lost.athlete)} signe chez ${name(lost.pseudo)}, offre plus haute de ${lost.diff} cr.${l}`,
          body`${name(lost.pseudo)} met ${lost.diff} cr. de plus et recrute ${name(lost.athlete)}${l}`,
        ]
      : [
          body`${name(lost.pseudo)} te souffle ${name(lost.athlete)}, même offre posée plus tôt${l}`,
          body`${name(lost.athlete)} signe chez ${name(lost.pseudo)} : même offre, posée avant la tienne${l}`,
          body`${name(lost.pseudo)} recrute ${name(lost.athlete)} au photo-finish, même enchère${l}`,
        ]
    : [];
  if (p.last) {
    const tally = p.bids ? `${recruits} au dernier tour. ` : "";
    return out([
      text(title`Mercato terminé`, body`${tally}Place aux alignements${l}`),
      text(title`Mercato : le marteau est tombé`, body`${tally}Ton équipe passe en chambre d'appel${l}`),
      text(title`Fin des engagements`, body`${tally}Mercato bouclé, va aligner ton équipe${l}`),
    ]);
  }
  if (!p.bids)
    return out([
      text(title`Mercato : tour ${r} révélé`, body`Aucune enchère de ta part. Va voir qui a recruté qui${l}`),
      text(title`Mercato : tour ${r} révélé`, body`Vu des tribunes : va voir qui a recruté qui${l}`),
      text(title`Mercato : résultats du tour ${r}`, body`Sans enchère ce tour-ci. Les recrues des autres t'attendent${l}`),
    ]);
  if (p.won === p.bids)
    return out([
      text(title`Mercato : ${recruits}`, body`Tour ${r} : toutes tes enchères passent, aucune recrue perdue${l}`),
      text(title`Carton plein : ${recruits}`, body`Tour ${r} du mercato : personne ne t'a soufflé d'athlète${l}`),
      text(title`Mercato : ${recruits}`, body`Tour ${r} : tous tes athlètes signent chez toi${l}`),
    ]);
  if (p.won === 0)
    return out([
      text(title`Mercato : ${recruits}`, body`Tour ${r} : aucune enchère gagnée, les autres ont misé plus${l}`),
      text(title`Mercato : ${recruits}`, body`Tour ${r} : tes athlètes signent tous ailleurs${l}`),
      ...(stolen.length ? [] : [text(title`Mercato : ${recruits}`, body`Tour ${r} : tes offres restent sur la table${l}`)]),
      ...stolen.slice(0, 2).map((b) => text(title`Mercato : ${recruits}`, b)),
    ]);
  return out(
    stolen.length
      ? stolen.map((b) => text(title`Mercato : ${recruits}`, b))
      : [
          text(title`Mercato : ${recruits}`, body`Tour ${r} : des athlètes signent ailleurs${l}`),
          text(title`Mercato : ${recruits}`, body`Tour ${r} : quelques enchères perdues au photo-finish${l}`),
          text(title`Mercato : ${recruits}`, body`Tour ${r} : une partie de tes cibles recrutée ailleurs${l}`),
        ],
  );
}

/**
 * The trash talk of an evening (#1093), in one league where the player has an opponent: overtaken
 * by a member, overtaking one, last with 0 pt, the only one to miss or to find the winner of a final.
 * @param {{ trigger: string, league_id: string, league_name: string, rank: number,
 *           players: number, other?: string, event?: { slug: string, discipline: string,
 *           gender: string } }} p
 * @param {string} evening
 * @param {number | null | undefined} leagues the player's prediction leagues
 * @returns {Variants}
 */
function trashTalkOf(p, evening, leagues) {
  const l = suffixOf(p.league_name, leagues);
  const o = name(p.other ?? "");
  const r = `${ordinal(p.rank)} sur ${p.players}`;
  const e = p.event ? name(labelOf(p.event)) : name("");
  /** @param {Text[]} variants @returns {Variants} */
  const out = (variants) => ({ url: `/ligues/${p.league_id}`, tag: `trash_talk-${evening}`, variants });
  if (p.trigger === "overtaken")
    return out([
      text(title`${o} te passe à la corde`, body`Te voilà ${r}, ${o} juste devant${l}`),
      text(title`${o} te double au virage`, body`Te voilà ${r}. Encore des tours pour revenir${l}`),
      text(title`${o} déboîte et te passe`, body`${r} désormais, ${o} prend ta place${l}`),
      text(title`${o} remonte et te dépasse`, body`Te voilà ${r}. ${o} prend la corde dans la ligne droite${l}`),
    ]);
  if (p.trigger === "overtook")
    return out([
      text(title`Tu déboîtes et tu passes ${o}`, body`Te voilà ${r}, couloir libre devant${l}`),
      text(title`${o} dans ton sillage`, body`Te voilà ${r}. Dépassement propre à la corde${l}`),
      text(title`Tu passes ${o} au virage`, body`${r} désormais. ${o} voit ton dossard s'éloigner${l}`),
      text(title`Dépassement réussi sur ${o}`, body`Te voilà ${r}. Belle accélération dans la ligne droite${l}`),
    ]);
  if (p.trigger === "last")
    return out([
      text(title`Un tour de retard`, body`${r} ce soir, 0 pt. Le peloton a fini sans toi${l}`),
      text(title`Lanterne rouge ce soir`, body`${r}, 0 pt : la dernière place du classement${l}`),
      text(title`0 pt, dernière place`, body`${r} ce soir. Tous les autres ont marqué${l}`),
      text(title`Dernier virage, 0 pt`, body`${r} ce soir. Le reste du peloton est déjà à l'arrivée${l}`),
    ]);
  if (p.trigger === "lone_miss")
    return out([
      text(title`Témoin tombé : le tien`, body`${e} : tout le monde avait le vainqueur, sauf toi${l}`),
      text(title`Faux départ en solo`, body`${e} : tous les autres ont trouvé le vainqueur${l}`),
      text(title`Le vainqueur t'a échappé`, body`${e} : toute la ligue l'avait, sauf toi${l}`),
      text(title`Erreur isolée : la tienne`, body`${e} : le vainqueur dans tous les pronos, sauf le tien${l}`),
    ]);
  return out([
    text(title`Échappée solitaire`, body`${e} : personne d'autre n'avait trouvé l'or${l}`),
    text(title`Coup de flair en solo`, body`${e} : ton vainqueur, personne d'autre ne l'avait${l}`),
    text(title`Tu pars en échappée`, body`${e} : l'or trouvé par toi et personne d'autre${l}`),
    text(title`L'or, rien que pour toi`, body`${e} : le reste de la ligue est passé à côté${l}`),
  ]);
}

/**
 * The reactions to my league moments (#672), grouped: one an hour at most.
 * @param {{ count: number, pseudo: string, league_id: string, league_name: string }} p
 * @param {number | null | undefined} leagues the player's prediction leagues
 * @returns {Variants}
 */
function momentReactionOf(p, leagues) {
  const l = suffixOf(p.league_name, leagues);
  const head =
    p.count > 1
      ? title`${name(p.pseudo)} +${p.count - 1} ont réagi`
      : title`${name(p.pseudo)} a réagi`;
  return {
    url: `/ligues/${p.league_id}?onglet=fil`,
    tag: "moment_reaction",
    variants: [
      text(head, body`La tribune s'est levée pour ton moment${l}`),
      text(head, body`Ton moment fait vibrer les gradins${l}`),
      text(head, body`Ovation dans le stade pour ton moment${l}`),
      text(head, body`Les gradins applaudissent ton moment, va voir${l}`),
    ],
  };
}

/** The animals of the statuettes and the metals (#1134), as on the profile. */
const ANIMALS = {
  lievre: "Lièvre",
  guepard: "Guépard",
  impala: "Impala",
  kangourou: "Kangourou",
  chat: "Chat",
  ours: "Ours",
  renard: "Renard",
};
const METALS = { gold: "d'or", silver: "d'argent", bronze: "de bronze" };
const STEPS = {
  gold: "La plus haute marche",
  silver: "Deuxième marche du podium",
  bronze: "Troisième marche du podium",
};

/**
 * A trophy just won (#1134), to its winner: a final podium (predictions or Manager league), a
 * Chrono figé, a Record de ligue, the laurel of the general ranking, the pentathlon
 * of a championship (`league_name` is the championship) or the Témoin d'or. The league comes last; the general ranking and the Témoin d'or have none.
 * @param {{ trophy: string, metal: "gold" | "silver" | "bronze" | null, animal: string | null,
 *           season: number, league_name: string | null, points: number | null }} p
 * @param {string} tag
 * @param {{ predictions?: number | null, manager?: number | null }} leagues
 * @returns {Variants}
 */
function trophyOf(p, tag, leagues) {
  const l = suffixOf(p.league_name, p.trophy === "manager" ? leagues.manager : leagues.predictions);
  const metal = p.metal ?? "gold";
  /** @param {Text[]} variants @returns {Variants} */
  const out = (variants) => ({ url: "/profil", tag, variants });
  if (p.trophy === "league" || p.trophy === "manager") {
    const key = /** @type {keyof typeof ANIMALS} */ (p.trophy === "league" ? p.animal : "lievre");
    const animal = ANIMALS[key] ?? ANIMALS.lievre;
    const statuette = `${animal} ${METALS[metal]}`;
    const place = metal === "gold" ? "1er" : metal === "silver" ? "2e" : "3e";
    const game = p.trophy === "manager" ? "de la saison Manager" : "au classement final";
    return out([
      text(title`${STEPS[metal]}`, body`${statuette} : ${place} ${game}${l}`),
      text(title`${statuette} pour toi`, body`${place} ${game}. Ta statuette est sur ton profil${l}`),
      text(title`Remise des médailles`, body`${statuette} : ${place} ${game}, monte sur le podium${l}`),
    ]);
  }
  if (p.trophy === "pentathlon") {
    const championship = name(p.league_name ?? "Championnat");
    return out([
      text(title`Pentathlon d'or`, body`1er du pentathlon, ${championship}`),
      text(title`Le pentathlon est à toi`, body`${championship} : 1er, ton trophée est sur ton profil`),
      text(title`Tour d'honneur du pentathlon`, body`${championship} : personne n'a fait mieux que toi`),
    ]);
  }
  if (p.trophy === "national_team") {
    const championship = name(p.league_name ?? "Championnat");
    return out([
      text(title`Sélection d'or`, body`1er de Ma sélection, ${championship}`),
      text(title`Sélectionneur en or`, body`${championship} : 1er de Ma sélection, ton trophée est sur ton profil`),
      text(title`Ta sélection gagne`, body`${championship} : personne n'a mieux choisi, 1er de Ma sélection`),
    ]);
  }
  if (p.trophy === "chrono") {
    const feat = p.points != null ? `${pts(p.points)} en une soirée` : "Ta soirée";
    return out([
      text(title`Chrono figé`, body`${feat} : la meilleure soirée de la ligue${l}`),
      text(title`Le chronomètre s'arrête sur toi`, body`${feat} : personne n'a fait mieux, Chrono figé${l}`),
      text(title`Soirée record : Chrono figé`, body`${feat}, le chrono de la saison est à toi${l}`),
    ]);
  }
  if (p.trophy === "record") {
    const feat = p.points != null ? `${pts(p.points)} sur une compétition` : "Ta compétition";
    return out([
      text(title`Record de ligue battu`, body`${feat} : ton nom au tableau des records${l}`),
      text(title`Nouveau record de ligue`, body`${feat}, personne n'a jamais fait mieux${l}`),
      text(title`Record homologué`, body`${feat} : le record de la ligue est à toi${l}`),
    ]);
  }
  if (p.trophy === "general") {
    const place = metal === "gold" ? "1er" : metal === "silver" ? "Top 3" : "Top 10";
    return out([
      text(title`${place} de la saison ${p.season}`, body`Laurier ${METALS[metal]} du classement général`),
      text(title`Laurier ${METALS[metal]} pour toi`, body`${place} du classement général ${p.season}`),
      text(title`Saison ${p.season} : tour d'honneur`, body`${place} du général, un laurier ${METALS[metal]} sur ton profil`),
    ]);
  }
  return out([
    text(title`Témoin d'or`, body`Une compétition finie devant le compte FrenchTrack`),
    text(title`Témoin d'or pour toi`, body`Saison ${p.season} : tu passes la ligne devant FrenchTrack`),
    text(title`Relais gagné contre FrenchTrack`, body`Témoin d'or ${p.season} : une compétition finie devant FrenchTrack`),
  ]);
}

/** Reminders worth nothing once their time is over: a short lifetime on the push service. */
const SHORT_LIVED = ["forgotten", "mercato_round", "lineup"];

const parisClock = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** « 18 h 30 », « 9 h », in Paris time. @param {string} iso */
const clockOf = (iso) => {
  const parts = Object.fromEntries(
    parisClock.formatToParts(new Date(iso)).map((part) => [part.type, part.value]),
  );
  const hour = Number(parts.hour);
  return parts.minute === "00" ? `${hour} h` : `${hour} h ${parts.minute}`;
};

/**
 * « Scout » (#1249), to the opponent of the player who put it down: who scouted their team, and
 * the lock before which they can still change everything.
 * @param {{ league_id: string, league_name: string, pseudo: string, competition_slug: string,
 *           lock_at: string }} p
 * @param {string} tag
 * @param {number | null | undefined} leagues the player's Manager leagues
 * @returns {Variants}
 */
function scoutOf(p, tag, leagues) {
  const o = name(p.pseudo);
  const l = suffixOf(p.league_name, leagues);
  const h = clockOf(p.lock_at);
  return {
    url: `/manager/${p.league_id}/alignement/${encodeURIComponent(p.competition_slug)}`,
    tag,
    variants: [
      text(title`${o} regarde ton échauffement`, body`Ton équipe est espionnée. Change tout avant ${h}${l}`),
      text(title`Un scout dans les tribunes`, body`${o} a vu ta compo. Tu peux tout changer jusqu'à ${h}${l}`),
      text(title`${o} espionne ton équipe`, body`Brouille les pistes : alignement modifiable jusqu'à ${h}${l}`),
    ],
  };
}

/**
 * « Sabotage » (#1262), a joker of the prediction leagues, to the target of a sabotage that hit,
 * at the lock: the event, the league, never who sabotaged (their name falls with the results).
 * @param {{ league_id: string, league_name: string,
 *           event: { slug: string, discipline: string, gender: string } }} p
 * @param {string} tag
 * @param {number | null | undefined} leagues the player's prediction leagues
 * @returns {Variants}
 */
function sabotagedOf(p, tag, leagues) {
  const l = suffixOf(p.league_name, leagues);
  const e = name(labelOf(p.event));
  return {
    url: `/ligues/${p.league_id}/epreuves/${encodeURIComponent(p.event.slug)}`,
    tag,
    variants: [
      text(title`Haie cassée dans ton couloir`, body`${e} saboté : tu y perds une partie de tes points${l}`),
      text(title`Sabotage sur ton ${e}`, body`Tu y perds une partie de tes points. Le nom tombe aux résultats${l}`),
      text(title`Obstacle posé dans ton couloir`, body`${e} : sabotage, tu perds une partie de tes points${l}`),
    ],
  };
}

/**
 * The admin alert (#1284), to the admins' devices, the day before: a final that locks within 24
 * hours with no start list, or no odds when its competition plays with odds. Opens the back-office
 * page of what is missing, the start list first.
 * @param {{ competition_name: string, no_start_list: boolean, no_odds: boolean,
 *           event: { slug: string, discipline: string, gender: string, lock_at: string } }} p
 * @param {string} tag
 * @param {number} now
 * @returns {Variants}
 */
function adminAlertOf(p, tag, now) {
  const e = name(labelOf(p.event));
  const c = name(p.competition_name);
  const d = durationOf(minutesUntil(p.event.lock_at, now));
  const slug = encodeURIComponent(p.event.slug);
  const url = `/admin/${slug}/${p.no_start_list ? "depart" : "cotes"}`;
  if (p.no_start_list && p.no_odds)
    return {
      url,
      tag,
      variants: [
        text(title`Ni partants ni cotes !`, body`${e}, ${c} : verrouillage dans ${d}. Liste et cotes à poser`),
        text(title`${e} : rien n'est prêt`, body`${c} : ni liste de départ ni cotes, verrouillage dans ${d}`),
        text(title`${e} vide`, body`Verrouillage dans ${d} sans liste ni cotes (${c}). Au back-office`),
      ],
    };
  if (p.no_start_list)
    return {
      url,
      tag,
      variants: [
        text(title`Pas de liste de départ !`, body`${e}, ${c} : verrouillage dans ${d}, personne au départ`),
        text(title`${e} sans partants`, body`${c} : verrouillage dans ${d}. Pose la liste avant les joueurs`),
        text(title`${e} : départ vide`, body`Verrouillage dans ${d} sans liste de départ (${c}). Au back-office`),
      ],
    };
  return {
    url,
    tag,
    variants: [
      text(title`Pas de cotes !`, body`${e}, ${c} : verrouillage dans ${d}, toujours sans cotes`),
      text(title`${e} sans cotes`, body`${c} : verrouillage dans ${d}. Pose les cotes avant les joueurs`),
      text(title`${e} : cotes à poser`, body`Verrouillage dans ${d} sans cotes (${c}). Au back-office`),
    ],
  };
}

/**
 * The work waiting in the back-office (#2301), one message for all of it: the results left to enter
 * after an evening, or the reports of the players. Only a number: a locked screen shows it.
 * @param {{ what: "results" | "reports", count: number }} p
 * @param {string} tag
 * @returns {Variants}
 */
function adminWorkOf(p, tag) {
  const s = p.count > 1 ? "s" : "";
  if (p.what === "results")
    return {
      url: "/admin",
      tag,
      variants: [
        text(title`Résultats à saisir`, body`${p.count} résultat${s} à saisir : les joueurs attendent leurs points`),
        text(title`Le tableau d'affichage est vide`, body`${p.count} épreuve${s} sans résultat officiel. À saisir au back-office`),
        text(title`La soirée n'est pas finie`, body`${p.count} résultat${s} à saisir avant de compter les points`),
      ],
    };
  return {
    url: "/admin/signalements",
    tag,
    variants: [
      text(title`Signalements à traiter`, body`${p.count} signalement${s} en attente de ta décision`),
      text(title`Le jury est demandé`, body`${p.count} signalement${s} à traiter au back-office`),
      text(title`Réclamation déposée`, body`${p.count} signalement${s} à examiner dans la file`),
    ],
  };
}

/**
 * An announcement or a poll the admin chose to tell the players about (#1216): its title (the
 * question of a poll), a link to the community page.
 * @param {{ what: "announcement" | "poll", title: string, link?: string }} p
 * @param {string} tag
 * @returns {Variants}
 */
function communityOf(p, tag) {
  const t = name(p.title);
  const url = p.link || "/communaute";
  if (p.what === "poll") {
    return {
      url,
      tag,
      variants: [
        text(title`Le micro est à toi`, body`${t} Réponds dans la communauté`),
        text(title`Sondage : le stade vote`, body`${t} Deux secondes pour répondre`),
        text(title`Le speaker te tend le micro`, body`${t} Réponds avant la clôture`),
      ],
    };
  }
  return {
    url,
    tag,
    variants: [
      text(title`Message du speaker`, body`${t} À lire dans la communauté`),
      text(title`Annonce au micro`, body`${t} Tout est dans la communauté`),
      text(title`Le speaker a une annonce`, body`${t} La suite dans la communauté`),
    ],
  };
}

/**
 * A free notification of the admin (#1330): the title and the message as they typed them
 * (title 40 characters at most, message 120: the database checks it), a link to a page of the app.
 * @param {{ title: string, message: string, link?: string }} p
 * @param {string} tag
 * @returns {Variants}
 */
function adminPushOf(p, tag) {
  return { url: p.link || "/communaute", tag, variants: [text(p.title, p.message)] };
}

/**
 * A suggestion of the player marked done by the team (#1349): the start of its text, a link to
 * « Mes suggestions ». An idea and a suggestion are « homologuées », a bug is repaired.
 * @param {{ what: "idea" | "bug" | "other", excerpt: string, link?: string }} p
 * @param {string} tag
 * @returns {Variants}
 */
function suggestionDoneOf(p, tag) {
  const e = name(p.excerpt);
  const url = p.link || "/profil/suggestions";
  if (p.what === "bug")
    return {
      url,
      tag,
      variants: [
        text(title`Ton bug est réparé`, body`« ${e} » : corrigé et en ligne. Merci`),
        text(title`Piste réparée grâce à toi`, body`Ton bug « ${e} » est corrigé`),
        text(title`Haie relevée : bug corrigé`, body`« ${e} » : c'est réparé. Merci du signalement`),
      ],
    };
  const [noun, judged] =
    p.what === "idea" ? ["Ton idée", "Idée validée"] : ["Ta suggestion", "Suggestion validée"];
  return {
    url,
    tag,
    variants: [
      text(title`${noun} est homologuée`, body`« ${e} » est en ligne. Merci`),
      text(title`${noun} passe la ligne`, body`« ${e} » : c'est en ligne, grâce à toi`),
      text(title`${judged} par les juges`, body`« ${e} » est en ligne. Va voir`),
    ],
  };
}

const parisDay = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  weekday: "long",
  day: "numeric",
});

/** « vendredi 13 à 20 h », in Paris time. @param {string} iso */
const dayClockOf = (iso) => `${parisDay.format(new Date(iso))} à ${clockOf(iso)}`;

/**
 * @typedef {{ league_id: string, league_name: string, invitation_id: string,
 *             leaving_pseudo: string, invitee_pseudo: string, expires_at?: string,
 *             takes_over_at?: string | null, replaced?: boolean }} Replacement
 */

/**
 * The replacement of a Manager team (#2271, #1984). Always the league name at the end: the invitee
 * is not in the league yet, and the player replaced no longer is. Nothing of the team (athletes,
 * budget, lineup): the invitee sees it once they accepted.
 * @param {"replacement_invite" | "replacement_notice" | "replacement_done"} kind
 * @param {Replacement} p @param {string} tag
 * @returns {Variants}
 */
function replacementOf(kind, p, tag) {
  const l = [" · ", name(p.league_name)];
  const o = name(p.leaving_pseudo);
  const i = name(p.invitee_pseudo);
  if (kind === "replacement_invite" && !p.takes_over_at) {
    const d = dayClockOf(/** @type {string} */ (p.expires_at));
    return {
      url: `/manager/invitations/${encodeURIComponent(p.invitation_id)}`,
      tag,
      variants: [
        text(title`${o} te passe le témoin`, body`Reprends son équipe Manager. Réponds avant ${d}${l}`),
        text(title`Relais : le témoin est pour toi`, body`${o} t'offre son équipe. Réponse avant ${d}${l}`),
        text(title`Une équipe Manager t'attend`, body`${o} te tend le témoin. Réponds avant ${d}${l}`),
      ],
    };
  }
  if (kind === "replacement_invite") {
    // The creator invited (#2263): the player replaced may refuse until then.
    const d = dayClockOf(p.takes_over_at);
    return {
      url: `/manager/invitations/${encodeURIComponent(p.invitation_id)}`,
      tag,
      variants: [
        text(title`Une équipe Manager t'attend`, body`L'équipe de ${o}, à reprendre dès ${d} sauf refus${l}`),
        text(title`Le témoin de ${o} pour toi`, body`Reprise possible dès ${d}, sauf refus d'ici là${l}`),
        text(title`Relais en vue pour toi`, body`Équipe de ${o} : à toi dès ${d}, sauf refus${l}`),
      ],
    };
  }
  if (kind === "replacement_notice") {
    const d = dayClockOf(/** @type {string} */ (p.takes_over_at));
    return {
      url: "/",
      tag,
      variants: [
        text(title`Ton équipe Manager est réclamée`, body`${i} la reprend dès ${d}, sauf refus de ta part${l}`),
        text(title`Garde ton couloir`, body`Sans refus avant ${d}, ${i} reprend ton équipe${l}`),
        text(title`Ton témoin va changer de main`, body`Refuse avant ${d} ou ${i} reprend ton équipe${l}`),
      ],
    };
  }
  if (p.replaced)
    return {
      url: "/manager",
      tag,
      variants: [
        text(title`Relais fait : ${i} a le témoin`, body`${i} a repris ton équipe Manager${l}`),
        text(title`Le témoin est passé`, body`Ton équipe court désormais avec ${i}${l}`),
        text(title`Passage de témoin réussi`, body`${i} reprend ton équipe. Merci pour ta course${l}`),
      ],
    };
  return {
    url: `/manager/${p.league_id}`,
    tag,
    variants: [
      text(title`Relais fait : ${i} a le témoin`, body`${i} a repris l'équipe de ${o}${l}`),
      text(title`Le témoin est passé`, body`L'équipe de ${o} court désormais avec ${i}${l}`),
      text(title`Passage de témoin réussi`, body`${i} reprend l'équipe de ${o}${l}`),
    ],
  };
}

/**
 * A corrected result gave the title of a finished Manager season to someone else (#3012): to the new
 * champion (`won`) and to the former one, always with the reason and the league. A name is null when
 * the team has no player any more.
 * @param {{ league_id: string, league_name: string, won: boolean, champion: string | null,
 *           former: string | null }} p
 * @param {string} tag
 * @returns {Variants}
 */
function titleChangeOf(p, tag) {
  const l = [" · ", name(p.league_name)];
  const other = name((p.won ? p.former : p.champion) ?? "Joueur parti");
  return {
    url: `/manager/${p.league_id}/fin-de-saison`,
    tag,
    variants: p.won
      ? [
          text(title`Le titre Manager te revient`, body`Résultat corrigé : tu passes devant ${other}${l}`),
          text(title`À toi la plus haute marche`, body`Résultat corrigé : le titre passe de ${other} à toi${l}`),
          text(title`Nouveau verdict : titre pour toi`, body`Résultat corrigé : tu finis devant ${other}${l}`),
        ]
      : [
          text(title`Ton titre Manager change de mains`, body`Résultat corrigé : ${other} passe devant toi${l}`),
          text(title`Nouveau verdict pour ta saison`, body`Résultat corrigé : le titre revient à ${other}${l}`),
          text(title`La photo-finish a été revue`, body`Résultat corrigé : ${other} prend le titre${l}`),
        ],
  };
}

/**
 * A prediction league with a new admin (#1326), named by the team in place of an inactive one: to
 * the new admin (`named`) and to the former one, who stays a member. Always the league name.
 * @param {{ league_id: string, league_name: string, pseudo: string, named: boolean }} p
 * `pseudo`: the new admin
 * @param {string} tag
 * @returns {Variants}
 */
function leagueAdminOf(p, tag) {
  const l = [" · ", name(p.league_name)];
  const n = name(p.pseudo);
  return {
    url: `/ligues/${p.league_id}`,
    tag,
    variants: p.named
      ? [
          text(title`Le témoin de la ligue est à toi`, body`L'équipe te confie la ligue : code, membres, clôture${l}`),
          text(title`Tu prends la tête de la ligue`, body`Son admin ne venait plus. À toi de la gérer${l}`),
          text(title`Une ligue entre tes mains`, body`Invitations, membres et clôture : c'est toi l'admin${l}`),
        ]
      : [
          text(title`Ta ligue change d'admin`, body`${n} la gère en ton absence, tu restes membre${l}`),
          text(title`Relais passé dans ta ligue`, body`${n} en devient l'admin, ta place est gardée${l}`),
          text(title`La ligue a un nouvel admin`, body`${n} prend le relais, tu restes en course${l}`),
        ],
  };
}

/**
 * Athletes of a saved podium who left the final (#3050): withdrawn or not qualified, never a health
 * reason. Who to replace and until when; opens the final.
 * @param {{ event: { slug: string, discipline: string, gender: string, lock_at: string },
 *           athletes: { name: string, reason: "withdrawn" | "not_qualified" }[] }} p
 * @param {string} tag
 * @returns {Variants}
 */
function podiumGapOf(p, tag) {
  const url = `/epreuves/${p.event.slug}`;
  const e = name(labelOf(p.event));
  const d = dayClockOf(p.event.lock_at);
  const women = p.event.gender === "F";
  const whyOf = (/** @type {{ reason: string }} */ a) =>
    a.reason === "withdrawn" ? "forfait" : `non ${women ? "qualifiée" : "qualifié"}`;
  const [a, b] = p.athletes;
  if (p.athletes.length > 2)
    return {
      url,
      tag,
      variants: [
        text(title`Ton podium est à refaire`, body`${e} : 3 forfaits ou non qualifiés. Verrou ${d}`),
        text(title`Trois marches vides`, body`${e} : 3 forfaits ou non qualifiés. Refais-le avant ${d}`),
        text(title`Podium vide : ${e}`, body`3 forfaits ou non qualifiés. Refais-le avant ${d}`),
      ],
    };
  if (b) {
    const who = [name(a.name), ` ${whyOf(a)}, `, name(b.name), ` ${whyOf(b)}`];
    return {
      url,
      tag,
      variants: [
        text(title`Deux marches vides : ${e}`, body`${who}. Remplace-les`),
        text(title`Podium incomplet : ${e}`, body`${who} : choisis-en deux autres`),
        text(title`À compléter : ${e}`, body`${who}. Choisis deux autres noms`),
      ],
    };
  }
  const n = name(a.name);
  const why = whyOf(a);
  const replace = { F: "remplace-la", M: "remplace-le" }[/** @type {"F" | "M"} */ (p.event.gender)] ?? "à remplacer";
  return {
    url,
    tag,
    variants: [
      text(title`${n} est ${why}`, body`${e} : ${replace} avant ${d}`),
      text(title`Podium incomplet : ${e}`, body`${n} est ${why}, ${replace} avant ${d}`),
      text(title`Une marche vide : ${e}`, body`${n} est ${why}, ${replace} avant ${d}`),
    ],
  };
}

/**
 * Every variant of a notification due, with its link and tag. `prediction_leagues` and
 * `manager_leagues` (#1982) count the player's leagues of each game: the league name is shown
 * only beyond one.
 * @param {{ kind: string, evening: string, ref?: string, payload: any,
 *           prediction_leagues?: number | null, manager_leagues?: number | null }} due
 * @param {number} [now]
 * @returns {Variants}
 */
export function notificationVariants(due, now = Date.now()) {
  const tag = `${due.kind}-${due.ref ?? ""}`;
  const p = due.payload;
  const predictions = due.prediction_leagues;
  const manager = due.manager_leagues;
  switch (due.kind) {
    case "moment_reaction":
      return momentReactionOf(p, predictions);
    case "mercato_round":
      return mercatoRoundOf(p, tag, now, manager);
    case "mercato_open":
      return mercatoOpenOf(p, tag, manager);
    case "lineup":
      return lineupOf(p, tag, now, manager);
    case "duel_over":
      return duelOverOf(p, tag, manager);
    case "mercato_reveal":
      return mercatoRevealOf(p, tag, manager);
    case "trash_talk":
      return trashTalkOf(p, due.evening, predictions);
    case "trophy":
      return trophyOf(p, tag, { predictions, manager });
    case "scout":
      return scoutOf(p, tag, manager);
    case "sabotaged":
      return sabotagedOf(p, tag, predictions);
    case "league_admin":
      return leagueAdminOf(p, tag);
    case "title_change":
      return titleChangeOf(p, tag);
    case "podium_gap":
      return podiumGapOf(p, tag);
    case "community":
      return communityOf(p, tag);
    case "suggestion_done":
      return suggestionDoneOf(p, tag);
    case "replacement_invite":
    case "replacement_notice":
    case "replacement_done":
      return replacementOf(due.kind, p, tag);
    case "admin_push":
      return adminPushOf(p, tag);
    case "admin_alert":
      return p.what ? adminWorkOf(p, tag) : adminAlertOf(p, tag, now);
    case "forgotten":
      return forgottenOf(p, due.evening, now);
    default:
      return recapOf(p, due.evening, predictions);
  }
}

/**
 * The text of a notification due: « Pronos oubliés », « Résultats du soir » (#681), a Manager one
 * (#836), the reactions to my moments (#672), the trash talk or the mercato reveal (#1093), a
 * trophy won (#1134). One
 * variant, always the same for the same player and the same thing.
 * @param {{ user_id?: string, kind: string, evening: string, ref?: string, payload: any,
 *           prediction_leagues?: number | null, manager_leagues?: number | null }} due
 * @param {number} [now]
 */
export function notificationOf(due, now = Date.now()) {
  return pick(
    notificationVariants(due, now),
    `${due.user_id ?? ""}|${due.kind}|${due.evening}|${due.ref ?? ""}`,
  );
}

/**
 * Every variant of the notification sent when the programme of a competition is published (#659).
 * @param {{ competition_slug: string, competition_name: string }} due
 * @returns {Variants}
 */
export function programVariants(due) {
  const c = name(due.competition_name);
  return {
    url: `/competitions?competition=${encodeURIComponent(due.competition_slug)}`,
    tag: `program-${due.competition_slug}`,
    variants: [
      text(title`L'horaire est affiché`, body`${c} : les finales sont ouvertes, pose tes podiums`),
      text(title`Le programme est au tableau`, body`${c} en ligne. Les finales attendent tes podiums`),
      text(title`Ouverture de la chambre d'appel`, body`${c} : programme en ligne, pose tes podiums`),
    ],
  };
}

/**
 * The text of the notification sent when the programme of a competition is published (#659).
 * @param {{ user_id?: string, competition_slug: string, competition_name: string }} due
 */
export function programNotificationOf(due) {
  return pick(programVariants(due), `${due.user_id ?? ""}|program|${due.competition_slug}`);
}


/**
 * Longest wait for one device. A push service answers in a second or two; 10 s leaves room for a
 * slow one, while a hanging one costs at most this much of the minute the run has (a device that
 * does not answer is counted as failed and the run moves on to the next one).
 */
export const PUSH_TIMEOUT_MS = 10_000;

/**
 * Sends one notification to one device: "sent"; "gone" when the device unsubscribed (404, 410);
 * otherwise the failed HTTP status, "timeout" (no answer after PUSH_TIMEOUT_MS) or "network", logged.
 * @param {(device: any, payload: string, options: any) => Promise<unknown>} push
 * @param {{ endpoint: string, p256dh: string, auth: string }} device
 * @param {string} payload
 * @param {number} ttl in seconds
 * @returns {Promise<"sent" | "gone" | number | "network" | "timeout">}
 */
async function sendOne(push, device, payload, ttl) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  try {
    // web-push's own `timeout` option stops the request; the race also covers a push that
    // never settles (a fake, or a socket the runtime keeps open).
    const timedOut = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("push timeout"), { timedOut: true })), PUSH_TIMEOUT_MS);
    });
    await Promise.race([
      push(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        payload,
        { TTL: ttl, urgency: "high", timeout: PUSH_TIMEOUT_MS },
      ),
      timedOut,
    ]);
    return "sent";
  } catch (error) {
    if (/** @type {{ timedOut?: boolean }} */ (error)?.timedOut) {
      console.error("push failed (timeout)");
      return "timeout";
    }
    const { statusCode, body } = /** @type {{ statusCode?: number, body?: string }} */ (error);
    if (statusCode === 404 || statusCode === 410) return "gone";
    console.error(`push failed (${statusCode ?? "network"}): ${body ?? error}`);
    return statusCode ?? "network";
  } finally {
    clearTimeout(timer);
  }
}

/** @param {Uint8Array} bytes */
const hexOf = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * #2106: one random token per device of each free send of the admin, reported by the device when
 * the notification is opened. The database only keeps its hash and the send, in the order of the
 * hashes: nothing leads back to a player or a device. Kept before sending, as a notification can
 * be opened at once. The count is a bonus: when the tokens cannot be kept, the sends leave without.
 * @param {any[]} due
 * @param {((tokens: { ref: string, hash: string }[]) => Promise<void>) | undefined} save
 * @returns {Promise<Map<any, string[]>>} for each free send of `due`, the token of each device
 */
async function openTokensOf(due, save) {
  /** @type {Map<any, string[]>} */
  const tokens = new Map();
  if (!save) return tokens;
  const kept = [];
  for (const notification of due) {
    if (notification.kind !== "admin_push") continue;
    /** @type {string[]} */
    const own = [];
    tokens.set(notification, own);
    for (let i = 0; i < notification.devices.length; i += 1) {
      const token = hexOf(crypto.getRandomValues(new Uint8Array(32)));
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      own.push(token);
      kept.push({ ref: notification.ref, hash: hexOf(new Uint8Array(digest)) });
    }
  }
  if (!kept.length) return tokens;
  try {
    await save(kept.sort((a, b) => (a.hash < b.hash ? -1 : 1)));
    return tokens;
  } catch (error) {
    console.error(`open tokens not kept: ${/** @type {{ code?: string }} */ (error)?.code ?? "error"}`);
    return new Map();
  }
}

/**
 * Sends what is due to every device of each player, then records it.
 * `push(device, payload, options)` sends one notification (web-push's sendNotification); it throws
 * an error with `statusCode` 404 or 410 when the device unsubscribed.
 * Then the same for the programmes published (#659), one notification per player and competition.
 * @param {{ due: () => Promise<any[]>, markSent: (sent: any[]) => Promise<void>,
 *           programDue: () => Promise<any[]>, markProgramSent: (sent: any[]) => Promise<void>,
 *           forget: (endpoints: string[]) => Promise<void>,
 *           saveOpenTokens?: (tokens: { ref: string, hash: string }[]) => Promise<void>,
 *           markAdminPushFailed?: (failed: { ref: string, failed: number }[]) => Promise<void> }} database
 * @param {(device: any, payload: string, options: any) => Promise<unknown>} push
 */
export async function sendDue(database, push) {
  const due = await database.due();
  const programs = await database.programDue();
  const openTokens = await openTokensOf(due, database.saveOpenTokens);
  /** @type {string[]} */
  const forgotten = [];
  /** Failed sends by kind and HTTP status (#527), in the order first met. */
  /** @type {Map<string, { kind: string, status: number | "network" | "timeout", count: number }>} */
  const failures = new Map();
  let failed = 0;

  /**
   * @param {string} kind
   * @param {any[]} devices
   * @param {{ title: string, body: string, url: string, tag: string }} notification
   * @param {number} ttl in seconds
   * @param {string[]} [tokens] the open token of each device, for a free send
   * @returns {Promise<number>} the devices that failed
   */
  async function sendToDevices(kind, devices, notification, ttl, tokens = []) {
    let failedHere = 0;
    for (const [i, device] of devices.entries()) {
      // Without a token, `open` is undefined and left out of the JSON.
      const payload = JSON.stringify({ ...notification, open: tokens[i] });
      const status = await sendOne(push, device, payload, ttl);
      if (status === "sent") continue;
      if (status === "gone") {
        forgotten.push(device.endpoint);
        continue;
      }
      failed += 1;
      failedHere += 1;
      const key = `${kind}:${status}`;
      const failure = failures.get(key) ?? { kind, status, count: 0 };
      failure.count += 1;
      failures.set(key, failure);
    }
    return failedHere;
  }

  /** The free sends of the admin (#1330) whose devices refused them: [{ ref, failed }]. */
  /** @type {{ ref: string, failed: number }[]} */
  const adminFailures = [];
  for (const notification of due) {
    const failedHere = await sendToDevices(
      notification.kind,
      notification.devices,
      notificationOf(notification),
      SHORT_LIVED.includes(notification.kind) ? 15 * 60 : 24 * 3600,
      openTokens.get(notification),
    );
    if (notification.kind === "admin_push" && failedHere)
      adminFailures.push({ ref: notification.ref, failed: failedHere });
  }
  for (const program of programs) {
    await sendToDevices(
      "program",
      program.devices,
      programNotificationOf(program),
      24 * 3600,
    );
  }
  if (due.length)
    await database.markSent(
      due.map(({ user_id, kind, evening, ref }) => ({ user_id, kind, evening, ref: ref ?? "" })),
    );
  if (programs.length)
    await database.markProgramSent(
      programs.map(({ user_id, competition_slug }) => ({ user_id, competition_slug })),
    );
  if (adminFailures.length && database.markAdminPushFailed)
    await database.markAdminPushFailed(adminFailures);
  if (forgotten.length) await database.forget(forgotten);
  return {
    sent: due.length + programs.length,
    forgotten: forgotten.length,
    failed,
    failures: [...failures.values()],
  };
}

/**
 * A real Manager league of the account a test goes to (#1277), so that the links of the Manager
 * examples open real pages: a head-to-head of the account, a competition and a closed mercato round
 * of the league, each null when the league has none yet.
 * @typedef {{ league_id: string, league_name: string, round: number | null,
 *             home_id: string | null, competition_slug: string | null,
 *             mercato_round: number | null }} TestLeague
 */

/**
 * One example of every notification, with invented data (#1016), each with its own tag so that
 * they do not replace one another on the phone. The Manager examples link to the account's own
 * Manager league when given (#1277), to the league's page when it lacks what the link needs, and
 * to « Manager » without a league: an invented league would open a page not found. The league
 * recaps and the scout show the league name, as for a player in two leagues (#1982).
 * @param {number} now
 * @param {TestLeague | null} [mine]
 */
export function testNotifications(now = Date.now(), mine = null) {
  const inMinutes = (/** @type {number} */ m) => new Date(now + m * 60_000).toISOString();
  const league = { league_id: "demo", league_name: "Les Lièvres" };
  const managerLeague = mine
    ? { league_id: mine.league_id, league_name: mine.league_name }
    : { ...league };
  const home = mine ? `/manager/${mine.league_id}` : "/manager";
  /** @template {{ url: string }} T @param {unknown} ready @param {T} sample @returns {T} */
  const linked = (ready, sample) => (ready ? sample : { ...sample, url: home });
  const duel = {
    ...managerLeague,
    round: mine?.round ?? 3,
    home_id: mine?.home_id ?? "demo",
    opponent: "Gazelle",
  };
  const slug = mine?.competition_slug ?? "demo";
  const revealed = (/** @type {number} */ round) => mine?.mercato_round ?? round;
  const events = [
    { slug: "100m-f", discipline: "100 m", gender: "F", lock_at: inMinutes(45) },
    { slug: "400mh-h", discipline: "400 m haies", gender: "M", lock_at: inMinutes(90) },
    { slug: "perche-f", discipline: "Perche", gender: "F", lock_at: inMinutes(120) },
  ];
  const recap = { finals: 3, players: 18, competition_slug: "demo" };
  const final = { slug: "800m-h", discipline: "800 m", gender: "M" };
  const trashTalk = [
    { trigger: "overtaken", other: "Gazelle", rank: 4, players: 8 },
    { trigger: "overtook", other: "Gazelle", rank: 3, players: 8 },
    { trigger: "last", rank: 8, players: 8 },
    { trigger: "lone_miss", event: final, rank: 5, players: 8 },
    { trigger: "lone_find", event: final, rank: 2, players: 8 },
  ];
  const manager = (/** @type {string} */ kind, /** @type {any} */ payload, leagues = 1) =>
    notificationOf({ kind, evening: "demo", ref: kind, payload, manager_leagues: leagues }, now);
  const samples = [
    notificationOf({ kind: "forgotten", evening: "a", payload: { events: events.slice(0, 1) } }, now),
    notificationOf({ kind: "forgotten", evening: "b", payload: { events } }, now),
    notificationOf({
      kind: "podium_gap",
      evening: "demo",
      ref: "demo",
      payload: { event: events[0], athletes: [{ name: "Athlète Démo", reason: "withdrawn" }] },
    }),
    notificationOf({ kind: "recap", evening: "c", payload: { ...recap, points: 12, rank: 1 } }),
    notificationOf({ kind: "recap", evening: "d", payload: { ...recap, points: 12, rank: 4 } }),
    notificationOf({ kind: "recap", evening: "e", payload: { ...recap, points: 0, rank: 12 } }),
    ...[
      { points: 12, league_rank: 1 },
      { points: 9, league_rank: 2 },
      { points: 3, league_rank: 6 },
      { points: 0, league_rank: 8 },
    ].map((p, i) =>
      notificationOf({
        kind: "recap",
        evening: `league-${i}`,
        // #1982: a player in two prediction leagues reads the league name at the end.
        prediction_leagues: 2,
        payload: { ...recap, ...league, ...p, rank: 4, league_event_slug: "800m-h", league_players: 8 },
      }),
    ),
    linked(mine, manager("mercato_round", { ...managerLeague, round: 2, ends_at: inMinutes(120) })),
    linked(mine, manager("mercato_open", { ...managerLeague, ends_at: inMinutes(600) })),
    linked(
      mine?.competition_slug,
      manager("lineup", {
        ...managerLeague,
        competition_slug: slug,
        competition_name: "Meeting de démo",
        lock_at: inMinutes(60),
      }),
    ),
    ...[
      [42, 38],
      [38, 42],
      [40, 40],
      [18, 52],
    ].map(([my, their]) =>
      linked(mine?.home_id, manager("duel_over", { ...duel, my_score: my, their_score: their })),
    ),
    ...[
      { round: 2, won: 3, bids: 3, last: false, lost: null },
      {
        round: 3,
        won: 2,
        bids: 4,
        last: false,
        lost: { pseudo: "Gazelle", athlete: "Athlète Démo", diff: 3 },
      },
      { round: 2, won: 0, bids: 3, last: false, lost: null },
      { round: 2, won: 0, bids: 0, last: false, lost: null },
      { round: 3, won: 1, bids: 2, last: true, lost: null },
    ].map((p) =>
      linked(
        mine?.mercato_round,
        manager("mercato_reveal", { ...managerLeague, ...p, round: revealed(p.round) }),
      ),
    ),
    linked(
      mine?.competition_slug,
      manager("scout", {
        ...managerLeague,
        pseudo: "Gazelle",
        competition_slug: slug,
        lock_at: inMinutes(90),
      }, 2),
    ),
    ...trashTalk.map((payload) =>
      notificationOf({ kind: "trash_talk", evening: "demo", payload: { ...league, ...payload } }),
    ),
    notificationOf({
      kind: "moment_reaction",
      evening: "f",
      payload: { ...league, count: 3, pseudo: "Gazelle" },
    }),
    manager("trophy", {
      ...league,
      trophy: "league",
      metal: "gold",
      animal: "guepard",
      season: 2026,
      points: null,
    }),
    manager("trophy", { ...league, trophy: "chrono", metal: null, animal: null, season: 2026, points: 84 }),
    programNotificationOf({ competition_slug: "demo", competition_name: "Meeting de démo" }),
    manager("admin_alert", {
      competition_name: "Meeting de démo",
      no_start_list: true,
      no_odds: true,
      event: { ...final, lock_at: inMinutes(20 * 60) },
    }),
    manager("admin_alert", { what: "results", count: 3 }),
    manager("admin_alert", { what: "reports", count: 2 }),
  ];
  return [
    ...samples.map((sample, index) => ({ ...sample, tag: `test-${index + 1}` })),
    {
      title: "Test réussi",
      body: "Les notifications French Track Prono marchent sur cet appareil",
      url: "/",
      tag: "test",
    },
  ];
}

/**
 * Sends one example of every notification to the given devices of an account (#977, #1016), to
 * check that push notifications reach a phone, and how they look, without waiting for a reminder
 * or a result. A device counts as sent when it got them all.
 * @param {{ endpoint: string, p256dh: string, auth: string }[]} devices
 * @param {(device: any, payload: string, options: any) => Promise<unknown>} push
 * @param {TestLeague | null} [mine] the account's Manager league, for the Manager links (#1277)
 */
export async function sendTest(devices, push, mine = null) {
  const payloads = testNotifications(Date.now(), mine).map((notification) => JSON.stringify(notification));
  /** @type {string[]} */
  const forgotten = [];
  let sent = 0;
  let failed = 0;
  for (const device of devices) {
    let outcome = "sent";
    for (const payload of payloads) {
      const status = await sendOne(push, device, payload, 15 * 60);
      if (status !== "sent") {
        outcome = status === "gone" ? "gone" : "failed";
        break;
      }
    }
    if (outcome === "sent") sent += 1;
    else if (outcome === "gone") forgotten.push(device.endpoint);
    else failed += 1;
  }
  return { sent, forgotten, failed };
}
