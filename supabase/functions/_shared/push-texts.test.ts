import { describe, expect, it } from "vitest";

import {
  BODY_MAX,
  TITLE_MAX,
  lengthOf,
  notificationOf,
  notificationVariants,
  programVariants,
  testNotifications,
} from "./push.mjs";

// #1093, #1982: every notification in the « meeting » tone, with the rules of the issues.
const now = new Date("2026-11-11T18:00:00Z").getTime();
const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
const segmenter = new Intl.Segmenter("fr", { granularity: "grapheme" });
const graphemes = (text: string) => Array.from(segmenter.segment(text), (s) => s.segment);
const isEmoji = (g: string) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g);
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

type Due = { user_id?: string; kind: string; evening: string; ref?: string; payload: unknown };

/** The worst case of the issue: a pseudo of 20 characters, a league of 30, long names. */
const PSEUDO = "Gazelle des Plateaux";
const LEAGUE = "Les Lièvres du Mercredi Soir !";
const league = { league_id: "l1", league_name: LEAGUE };
const final = (slug: string, discipline: string, gender: string, minutes: number) => ({
  slug,
  discipline,
  gender,
  lock_at: at(minutes),
});
const longFinals = [
  final("3000m-steeple-f", "3000 m steeple", "F", 45),
  final("4x400m-x", "4 × 400 m relais", "X", 90),
  final("longueur-m", "Saut en longueur", "M", 95),
  final("perche-f", "Saut à la perche", "F", 100),
];
const finalOf = { slug: "3000m-steeple-f", discipline: "3000 m steeple", gender: "F" };
const duel = { ...league, round: 12, home_id: "u9", opponent: PSEUDO };
const reveal = { ...league, round: 3, won: 2, bids: 4, last: false, lost: null };
const replacement = {
  ...league,
  invitation_id: "i1",
  leaving_pseudo: PSEUDO,
  invitee_pseudo: "Antilope des Hauts Bois",
  expires_at: "2026-12-30T22:30:00Z",
  takes_over_at: "2026-12-28T22:30:00Z",
};
const stolen = { pseudo: PSEUDO, athlete: "Femke Bol-Van der Westhuizen", diff: 125 };

const WORST: Due[] = [
  { kind: "forgotten", evening: "e", payload: { events: longFinals.slice(0, 1) } },
  { kind: "forgotten", evening: "e", payload: { events: longFinals.slice(0, 2) } },
  { kind: "forgotten", evening: "e", payload: { events: longFinals } },
  ...[
    { points: 128, rank: 1 },
    { points: 128, rank: 104 },
    { points: 0, rank: 1204 },
    { points: 3, rank: null },
  ].map((p) => ({
    kind: "recap",
    evening: "e",
    payload: { ...p, finals: 12, players: 1250, competition_slug: "meeting" },
  })),
  {
    kind: "recap",
    evening: "e",
    payload: { points: 0, rank: null, finals: 1, players: 0, competition_slug: "m" },
  },
  // #1156: in the main league, the evening won, on the podium, far, 0 pt.
  ...[
    { points: 128, league_rank: 1 },
    { points: 128, league_rank: 3 },
    { points: 128, league_rank: 1204 },
    { points: 0, league_rank: 1204 },
  ].map((p) => ({
    kind: "recap",
    evening: "e",
    payload: {
      ...league,
      ...p,
      rank: 1204,
      finals: 12,
      players: 1250,
      competition_slug: "meeting",
      league_event_slug: "3000m-steeple-f",
      league_players: 1250,
    },
  })),
  { kind: "mercato_round", evening: "e", ref: "r", payload: { ...league, round: 12, ends_at: at(90) } },
  {
    kind: "lineup",
    evening: "e",
    ref: "r",
    payload: {
      ...league,
      competition_slug: "c",
      competition_name: "Championnats d'Europe en salle 2027",
      lock_at: at(150),
    },
  },
  ...[
    [2310, 1980],
    [5200, 1800],
    [1980, 2310],
    [1800, 5200],
    [1980, 1980],
    [0, 0],
  ].map(([my, their]) => ({
    kind: "duel_over",
    evening: "e",
    ref: "r",
    payload: { ...duel, my_score: my, their_score: their },
  })),
  ...[
    reveal,
    { ...reveal, won: 4 },
    { ...reveal, won: 0 },
    { ...reveal, won: 0, lost: stolen },
    { ...reveal, lost: stolen },
    { ...reveal, lost: { ...stolen, diff: 0 } },
    { ...reveal, bids: 0, won: 0 },
    { ...reveal, last: true },
    { ...reveal, last: true, bids: 0, won: 0 },
  ].map((payload) => ({ kind: "mercato_reveal", evening: "e", ref: "r", payload })),
  ...[
    { trigger: "overtaken", other: PSEUDO },
    { trigger: "overtook", other: PSEUDO },
    { trigger: "last" },
    { trigger: "lone_miss", event: finalOf },
    { trigger: "lone_find", event: finalOf },
  ].map((p) => ({
    kind: "trash_talk",
    evening: "e",
    payload: { ...league, ...p, rank: 49, players: 50 },
  })),
  // #2271: the replacement of a Manager team, with the longest pseudos and league.
  ...[
    { kind: "replacement_invite", payload: { ...replacement, takes_over_at: null } },
    { kind: "replacement_invite", payload: replacement },
    { kind: "replacement_notice", payload: replacement },
    { kind: "replacement_done", payload: { ...replacement, replaced: true } },
    { kind: "replacement_done", payload: { ...replacement, replaced: false } },
  ].map((due) => ({ ...due, evening: "e", ref: "i1" })),
  ...[1, 2, 15].map((count) => ({
    kind: "moment_reaction",
    evening: "e",
    payload: { ...league, count, pseudo: PSEUDO },
  })),
  // #1249: « Scout », with the longest pseudo and league.
  {
    kind: "scout",
    evening: "e",
    ref: "l1:c1:u1",
    payload: {
      ...league,
      pseudo: PSEUDO,
      competition_slug: "meeting-paris",
      lock_at: "2026-11-11T17:30:00Z",
    },
  },
  // #1262: « Sabotage », with the longest event and league.
  { kind: "sabotaged", evening: "e", ref: "l1:e1:u1", payload: { ...league, event: finalOf } },
  // #1326: a league with a new admin, told to them and to the former one.
  ...[true, false].map((named) => ({
    kind: "league_admin",
    evening: "e",
    ref: "a1",
    payload: { ...league, pseudo: PSEUDO, named },
  })),
  // #3012: the title of a finished Manager season given to someone else by a corrected result.
  ...[true, false].map((won) => ({
    kind: "title_change",
    evening: "e",
    ref: "l1:1",
    payload: { ...league, won, champion: PSEUDO, former: PSEUDO },
  })),
  // #3050: a podium one, two or three athletes left, with the longest names and final.
  ...[1, 2, 3].flatMap((n) =>
    ["F", "M", "X"].map((gender) => ({
      kind: "podium_gap",
      evening: "e",
      ref: "e1",
      payload: {
        event: { ...finalOf, gender, lock_at: "2026-12-30T22:30:00Z" },
        athletes: ["withdrawn", "not_qualified", "withdrawn"]
          .slice(0, n)
          .map((reason) => ({ name: "Femke Bol-Van der Westhuizen", reason })),
      },
    })),
  ),
  // #1284: the admin alert, in its three cases, with the longest event and competition.
  ...[
    { no_start_list: true, no_odds: true },
    { no_start_list: true, no_odds: false },
    { no_start_list: false, no_odds: true },
  ].map((missing) => ({
    kind: "admin_alert",
    evening: "e",
    ref: "e1",
    payload: {
      ...missing,
      competition_name: "Championnats d'Europe en salle 2027",
      event: { ...finalOf, lock_at: at(23 * 60 + 59) },
    },
  })),
  // #2301: the work waiting in the back-office, one thing or many.
  ...["results", "reports"].flatMap((what) =>
    [1, 9999].map((count) => ({
      kind: "admin_alert",
      evening: "e",
      ref: `${what}:2026-11-11`,
      payload: { what, count },
    })),
  ),
  // #1216: an announcement and a poll, with the longest title (60) and question (120).
  {
    kind: "community",
    evening: "e",
    ref: "announcement:a1",
    payload: { what: "announcement", title: "T".repeat(60), link: "/communaute" },
  },
  {
    kind: "community",
    evening: "e",
    ref: "poll:p1",
    payload: { what: "poll", title: "Q".repeat(120), link: "/communaute" },
  },
  // #1349: a suggestion done, of each kind, with the longest excerpt (60).
  ...(["idea", "bug", "other"] as const).map((what) => ({
    kind: "suggestion_done",
    evening: "e",
    ref: "suggestion:s1",
    payload: { what, excerpt: "E".repeat(60), link: "/profil/suggestions" },
  })),
  // #1134: every trophy, in every metal, with the longest statuette and points.
  ...[
    ...(["gold", "silver", "bronze"] as const).flatMap((metal) => [
      { trophy: "league", metal, animal: "kangourou" },
      { trophy: "manager", metal, animal: "lievre" },
      { trophy: "general", metal, animal: null, league_id: null, league_name: null },
    ]),
    {
      trophy: "pentathlon",
      metal: "gold",
      animal: "renard",
      league_name: "Championnats du monde d'athlétisme en plein air de Pékin 2027",
    },
    {
      trophy: "national_team",
      metal: "gold",
      animal: "lievre",
      league_name: "Championnats du monde d'athlétisme en plein air de Pékin 2027",
    },
    { trophy: "chrono", metal: null, animal: null, points: 1284 },
    { trophy: "chrono", metal: null, animal: null, points: null },
    { trophy: "record", metal: null, animal: null, points: 2312 },
    { trophy: "record", metal: null, animal: null, points: null },
    { trophy: "witness", metal: null, animal: null, league_id: null, league_name: null },
  ].map((p) => ({
    kind: "trophy",
    evening: "e",
    ref: "n1",
    payload: { ...league, season: 2026, points: null, ...p },
  })),
];

/** #1982: the worst case shows the league name, as for a player in two leagues of each game. */
const inTwoLeagues = (due: Due) => ({ ...due, prediction_leagues: 2, manager_leagues: 2 });

const allVariants = () => [
  ...WORST.map((due) => notificationVariants(inTwoLeagues(due), now).variants),
  ...WORST.map((due) => notificationVariants(due, now).variants),
  programVariants({ competition_slug: "c", competition_name: "Championnats d'Europe en salle 2027" })
    .variants,
];

describe("notification texts (#1093, #1982)", () => {
  it("keeps every variant within 35 characters for the title and 80 for the body", () => {
    for (const { title, body } of allVariants().flat()) {
      expect(lengthOf(title), title).toBeLessThanOrEqual(TITLE_MAX);
      expect(lengthOf(body), body).toBeLessThanOrEqual(BODY_MAX);
    }
  });

  it("writes no emoji, and ends a body with « · » then the league when it has one (#1851)", () => {
    const samples = [...allVariants().flat(), ...testNotifications(now)];
    for (const { title, body } of samples) {
      expect(graphemes(title).some(isEmoji), title).toBe(false);
      expect(graphemes(body).some(isEmoji), body).toBe(false);
      expect(title, title).not.toMatch(EMOJI);
      expect(body, body).not.toMatch(EMOJI);
    }
    for (const { body } of allVariants().flat()) {
      const [, after] = body.split(" · ");
      // The league comes last, maybe shortened; nothing else after it.
      expect(after === undefined || LEAGUE.startsWith(after.replace(/…$/, "")), body).toBe(true);
    }
  });

  it("never genders the player (the admin alert aside)", () => {
    const players = WORST.filter((due) => due.kind !== "admin_alert").map(inTwoLeagues);
    for (const { title, body } of players.flatMap((due) => notificationVariants(due, now).variants)) {
      expect(`${title} ${body}`, `${title} | ${body}`).not.toMatch(
        /(?<!\p{L})(il|elle|seule?|prête?|aligné|restée?|doublée?|dernière? ce soir)(?!\p{L})/iu,
      );
    }
  });

  it("offers three or four variants per case", () => {
    for (const variants of allVariants()) {
      expect(variants.length).toBeGreaterThanOrEqual(3);
      expect(variants.length).toBeLessThanOrEqual(4);
    }
  });

  it("picks the same variant for the same player and evening, and uses them all across players", () => {
    const due = { ...WORST[3]!, user_id: "u1" };
    expect(notificationOf(due, now)).toEqual(notificationOf(due, now));
    const titles = new Set(
      Array.from({ length: 200 }, (_, i) => notificationOf({ ...due, user_id: `u${i}` }, now).title),
    );
    expect(titles.size).toBe(notificationVariants(due, now).variants.length);
  });

  it("shortens a name too long for the line with an ellipsis, and only then", () => {
    const short = { ...league, league_name: "Les Lièvres" };
    const due = {
      kind: "mercato_round",
      evening: "e",
      ref: "r",
      manager_leagues: 2,
      payload: { ...short, round: 2, ends_at: at(90) },
    };
    for (const { body } of notificationVariants(due, now).variants) expect(body).toMatch(/Les Lièvres$/);
    const long = { ...due, payload: { ...due.payload, league_name: "L".repeat(60) } };
    for (const { body } of notificationVariants(long, now).variants) {
      expect(body).toMatch(/L…$/);
      expect(lengthOf(body)).toBeLessThanOrEqual(BODY_MAX);
    }
  });

  it("shows the league name only to a player in more than one league of the game (#1982)", () => {
    const short = { ...league, league_name: "Les Lièvres" };
    const manager = { kind: "duel_over", evening: "e", ref: "r", payload: { ...duel, ...short, opponent: "Gazelle", my_score: 5, their_score: 4 } };
    const predictions = { kind: "trash_talk", evening: "e", payload: { ...short, trigger: "last", rank: 8, players: 8 } };
    const bodies = (due: object) =>
      notificationVariants(due as Due, now).variants.map((v: { body: string }) => v.body);
    for (const b of bodies({ ...manager, manager_leagues: 2 })) expect(b).toMatch(/ · Les Lièvres$/);
    for (const b of bodies({ ...predictions, prediction_leagues: 2 })) expect(b).toMatch(/ · Les Lièvres$/);
    for (const due of [
      manager,
      { ...manager, manager_leagues: 1 },
      { ...manager, manager_leagues: null, prediction_leagues: 3 },
      predictions,
      { ...predictions, prediction_leagues: 1 },
      { ...predictions, manager_leagues: 3 },
    ])
      for (const b of bodies(due)) {
        expect(b).not.toContain(" · ");
        expect(b).not.toContain("Les Lièvres");
      }
  });
});

/** Every variant of a due notification, title and body together. */
const texts = (due: Due) =>
  notificationVariants(due, now).variants.map((v: { title: string; body: string }) => `${v.title} | ${v.body}`);

describe("what each notification says (#1093, #1982)", () => {
  it("tells the author their suggestion is done, and opens « Mes suggestions » (#1349)", () => {
    const due = {
      kind: "suggestion_done",
      evening: "e",
      ref: "suggestion:s1",
      payload: { what: "bug", excerpt: "Le bouton Envoyer ne répond pas", link: "/profil/suggestions" },
    };
    expect(notificationOf(due, now)).toMatchObject({
      url: "/profil/suggestions",
      tag: "suggestion_done-suggestion:s1",
    });
    for (const t of texts(due)) expect(t).toContain("Le bouton Envoyer ne répond pas");
  });

  it("tells the admins what a final locking within 24 hours misses, and opens its page (#1284)", () => {
    const due = (missing: object) => ({
      kind: "admin_alert",
      evening: "e",
      ref: "e1",
      payload: {
        no_start_list: false,
        no_odds: false,
        ...missing,
        competition_name: "Meeting de Paris",
        event: { slug: "100m-f", discipline: "100 m", gender: "F", lock_at: at(20 * 60) },
      },
    });
    const both = due({ no_start_list: true, no_odds: true });
    expect(notificationOf(both, now)).toMatchObject({ url: "/admin/100m-f/depart", tag: "admin_alert-e1" });
    expect(notificationOf(due({ no_start_list: true }), now).url).toBe("/admin/100m-f/depart");
    expect(notificationOf(due({ no_odds: true }), now).url).toBe("/admin/100m-f/cotes");
    expect(texts(both)[0]).toBe(
      "Ni partants ni cotes ! | 100 m F, Meeting de Paris : verrouillage dans 20 h. Liste et cotes à poser",
    );
    for (const t of texts(both)) expect(t).toMatch(/liste.*cotes|partants.*cotes/i);
    for (const t of texts(due({ no_start_list: true }))) {
      expect(t).toMatch(/liste de départ|partants/);
      expect(t).not.toContain("cotes");
    }
    for (const t of texts(due({ no_odds: true }))) {
      expect(t).toContain("cotes");
      expect(t).not.toMatch(/liste|partants/);
    }
    for (const t of texts(both)) expect(t).toMatch(/100 m F.*20 h|20 h.*100 m F/);
  });

  it("tells the admins how many results and reports wait, and opens the page that settles them (#2301)", () => {
    const due = (what: string, count: number) => ({
      kind: "admin_alert",
      evening: "2026-11-11",
      ref: `${what}:2026-11-11`,
      payload: { what, count },
    });
    expect(notificationOf(due("results", 3), now)).toMatchObject({
      url: "/admin",
      tag: "admin_alert-results:2026-11-11",
    });
    expect(notificationOf(due("reports", 3), now)).toMatchObject({
      url: "/admin/signalements",
      tag: "admin_alert-reports:2026-11-11",
    });
    for (const t of texts(due("results", 3))) expect(t).toMatch(/3 (résultats|épreuves)/);
    for (const t of texts(due("results", 1))) expect(t).toMatch(/1 (résultat|épreuve)(?!s)/);
    for (const t of texts(due("reports", 3))) expect(t).toMatch(/3 signalements/);
    for (const t of texts(due("reports", 1))) expect(t).toMatch(/1 signalement(?!s)/);
  });

  it("tells the target of a sabotage the event and the league, never the saboteur (#1262)", () => {
    const due = {
      kind: "sabotaged",
      evening: "e",
      ref: "l1:e1:u1",
      prediction_leagues: 2,
      payload: {
        ...league,
        league_name: "Les Lièvres",
        event: { slug: "100m-f", discipline: "100 m", gender: "F" },
      },
    };
    expect(notificationOf(due, now)).toMatchObject({
      url: "/ligues/l1/epreuves/100m-f",
      tag: "sabotaged-l1:e1:u1",
    });
    const all = texts(due);
    expect(all[0]).toBe(
      "Haie cassée dans ton couloir | 100 m F saboté : tu y perds une partie de tes points · Les Lièvres",
    );
    for (const t of all) {
      expect(t).toContain("100 m F");
      expect(t).toContain("perds une partie de tes points");
    }
  });

  it("tells the opponent who scouted their team, and the lock in Paris time (#1249)", () => {
    const due = {
      kind: "scout",
      evening: "e",
      ref: "l1:c1:u1",
      manager_leagues: 2,
      payload: {
        ...league,
        league_name: "Les Lièvres",
        pseudo: "Gazelle",
        competition_slug: "meeting-paris",
        lock_at: "2026-11-11T17:30:00Z",
      },
    };
    expect(notificationOf(due, now)).toMatchObject({
      url: "/manager/l1/alignement/meeting-paris",
      tag: "scout-l1:c1:u1",
    });
    const all = texts(due);
    expect(all[0]).toBe(
      "Gazelle regarde ton échauffement | Ton équipe est espionnée. Change tout avant 18 h 30 · Les Lièvres",
    );
    for (const t of all) {
      expect(t).toContain("Gazelle");
      expect(t).toContain("18 h 30");
    }
  });

  it("tells the forgotten final and the time left before its lock", () => {
    const due = { kind: "forgotten", evening: "2026-11-11", payload: { events: [final("100m-f", "100 m", "F", 10)] } };
    expect(notificationOf(due, now)).toMatchObject({ url: "/epreuves/100m-f", tag: "forgotten-2026-11-11" });
    for (const t of texts(due)) expect(t).toContain("10 min");
    for (const t of texts(due)) expect(t).toContain("100 m F");
  });

  it("lists two forgotten finals, and « + n autres » beyond", () => {
    const two = { kind: "forgotten", evening: "e", payload: { events: longFinals.slice(0, 2).map((e) => ({ ...e, discipline: "100 m" })) } };
    for (const t of texts(two)) expect(t).toMatch(/100 m F, 100 m mixte\. /);
    const four = { kind: "forgotten", evening: "e", payload: { events: [final("a", "100 m", "F", 45), final("b", "400 m", "M", 50), ...longFinals.slice(2)] } };
    for (const t of texts(four)) {
      expect(t).toContain("100 m F, 400 m H + 2 autres");
      expect(t).toContain("45 min");
      expect(t).toContain("4");
    }
  });

  it("tells the points, the place and the finals of the evening", () => {
    const recap = (p: object) => ({
      kind: "recap",
      evening: "2026-11-11",
      payload: { points: 9, finals: 2, rank: 4, players: 120, competition_slug: "meeting-paris", ...p },
    });
    expect(notificationOf(recap({}))).toMatchObject({ url: "/", tag: "recap-2026-11-11" });
    expect(texts(recap({}))[0]).toBe("À l'affichage : 4e, 9 pts | 4e sur 120, 2 finales. Les séries, pas encore la finale");
    for (const t of texts(recap({}))) expect(t).toMatch(/9 pts.*\| 4e sur 120, 2 finales\. /);
    for (const t of texts(recap({ points: 12, rank: 1 }))) expect(t).toMatch(/12 pts.*\| 1er sur 120/);
    for (const t of texts(recap({ points: 12, rank: 2 }))) {
      expect(t).toMatch(/12 pts.*\| 2e sur 120/);
      expect(t).toMatch(/podium|l'or|Médaille/);
    }
    expect(texts(recap({ points: 12, rank: 3 })).some((t) => t.includes("Médaille de bronze"))).toBe(true);
    for (const t of texts(recap({ points: 1 }))) expect(t).toMatch(/1 pt(?!s)/);
    for (const t of texts(recap({ points: 0, rank: 1 }))) {
      expect(t).toContain("0 pt");
      expect(t).toContain("| 1er sur 120, 2 finales. ");
    }
    expect(texts(recap({ points: 0 }))[0]).toBe("NM : aucune marque | 4e sur 120, 2 finales. 0 pt, aucun essai mesuré");
    for (const t of texts(recap({ finals: 1, rank: null }))) expect(t).toContain("| Ta finale est calculée.");
    for (const t of texts(recap({ finals: 1, rank: null }))) expect(t).not.toMatch(/undefined|null/);
  });

  it("names the athlete who left a podium, why and until when to replace them (#3050)", () => {
    const due = (reason: string, gender = "F") => ({
      kind: "podium_gap",
      evening: "e",
      ref: "e1",
      payload: {
        event: { slug: "100m-f", discipline: "100 m", gender, lock_at: "2026-11-13T19:00:00Z" },
        athletes: [{ name: "Ana Test", reason }],
      },
    });
    expect(notificationOf(due("withdrawn"), now)).toMatchObject({ url: "/epreuves/100m-f", tag: "podium_gap-e1" });
    for (const t of texts(due("withdrawn"))) {
      expect(t).toMatch(/Ana Test est forfait.*remplace-la avant vendredi 13 à 20 h/);
      expect(t).toContain("100 m F");
    }
    for (const t of texts(due("not_qualified", "M")))
      expect(t).toMatch(/Ana Test est non qualifié(?!e).*remplace-le avant/);
  });

  it("tells the end of a mercato round in hours and minutes, with its league", () => {
    const due = { kind: "mercato_round", evening: "e", ref: "l1:2", manager_leagues: 2, payload: { ...league, league_name: "Les Lièvres", round: 2, ends_at: at(90) } };
    expect(notificationOf(due, now)).toMatchObject({ url: "/manager/l1/catalogue", tag: "mercato_round-l1:2" });
    expect(texts(due)[0]).toBe("Mercato : la cloche a sonné | Plus que 1 h 30 pour tes enchères du tour 2 · Les Lièvres");
    for (const t of texts(due)) {
      expect(t).toContain("1 h 30");
      expect(t).toMatch(/[Tt]our 2/);
      expect(t).toMatch(/ · Les Lièvres$/);
    }
  });

  it("invites a player to take a Manager team: who goes, the league and the deadline, and opens the invitation (#2271)", () => {
    const payload = { ...league, league_name: "Les Lièvres", invitation_id: "i1", leaving_pseudo: "Gazelle", invitee_pseudo: "Antilope", expires_at: "2026-11-13T19:00:00Z", takes_over_at: null };
    const due = { kind: "replacement_invite", evening: "e", ref: "i1", payload };
    expect(notificationOf(due, now)).toMatchObject({ url: "/manager/invitations/i1", tag: "replacement_invite-i1" });
    for (const t of texts(due)) {
      expect(t).toContain("Gazelle");
      expect(t).toContain("vendredi 13 à 20 h");
      // The league ends the body even for a player in no league: the invitee is not in it.
      expect(t).toMatch(/ · Les Lièvres$/);
      expect(t).not.toMatch(/athlète|budget|alignement|points/i);
    }
    // The creator invited (#2263): the team is free only after the notice.
    const notice = { ...due, payload: { ...payload, takes_over_at: "2026-11-12T19:00:00Z" } };
    for (const t of texts(notice)) {
      expect(t).toContain("jeudi 12 à 20 h");
      expect(t).toMatch(/refus/);
    }
  });

  it("tells the player the creator wants replaced who would take the team, and until when to refuse (#2271)", () => {
    const payload = { ...league, league_name: "Les Lièvres", invitation_id: "i1", leaving_pseudo: "Gazelle", invitee_pseudo: "Antilope", expires_at: "2026-11-14T19:00:00Z", takes_over_at: "2026-11-12T19:00:00Z" };
    const due = { kind: "replacement_notice", evening: "e", ref: "i1", payload };
    expect(notificationOf(due, now)).toMatchObject({ url: "/", tag: "replacement_notice-i1" });
    for (const t of texts(due)) {
      expect(t).toContain("Antilope");
      expect(t).toContain("jeudi 12 à 20 h");
      expect(t).toMatch(/ · Les Lièvres$/);
    }
  });

  it("tells the player replaced and the one who invited that the team was taken (#2271)", () => {
    const payload = { ...league, league_name: "Les Lièvres", invitation_id: "i1", leaving_pseudo: "Gazelle", invitee_pseudo: "Antilope", replaced: true };
    const replaced = { kind: "replacement_done", evening: "e", ref: "i1", payload };
    expect(notificationOf(replaced, now)).toMatchObject({ url: "/manager", tag: "replacement_done-i1" });
    for (const t of texts(replaced)) {
      expect(t).toContain("Antilope");
      expect(t).toMatch(/[Tt]on équipe/);
      expect(t).toMatch(/ · Les Lièvres$/);
    }
    const inviter = { ...replaced, payload: { ...payload, replaced: false } };
    expect(notificationOf(inviter, now)).toMatchObject({ url: "/manager/l1" });
    for (const t of texts(inviter)) {
      expect(t).toContain("Antilope");
      expect(t).toContain("Gazelle");
      expect(t).not.toMatch(/[Tt]on équipe/);
    }
  });

  it("tells the new champion and the former one that a corrected result moved the title (#3012)", () => {
    const payload = { ...league, league_name: "Les Lièvres", won: true, champion: "Gazelle", former: "Antilope" };
    const won = { kind: "title_change", evening: "e", ref: "l1:1", payload };
    expect(notificationOf(won, now)).toMatchObject({ url: "/manager/l1/fin-de-saison", tag: "title_change-l1:1" });
    const lost = { ...won, payload: { ...payload, won: false } };
    for (const [due, other, me] of [[won, "Antilope", "Gazelle"], [lost, "Gazelle", "Antilope"]] as const) {
      for (const t of texts(due)) {
        expect(t).toContain("Résultat corrigé");
        expect(t).toContain(other);
        expect(t).not.toContain(me);
        expect(t).toMatch(/ · Les Lièvres$/);
      }
    }
    for (const t of texts({ ...lost, payload: { ...payload, won: false, champion: null } })) {
      expect(t).toContain("Joueur parti");
    }
  });

  it("tells the new admin of a league and the former one, with the league (#1326)", () => {
    const payload = { ...league, league_name: "Les Lièvres", pseudo: "Gazelle", named: true };
    const named = { kind: "league_admin", evening: "e", ref: "a1", payload };
    expect(notificationOf(named, now)).toMatchObject({ url: "/ligues/l1", tag: "league_admin-a1" });
    for (const t of texts(named)) {
      expect(t).toMatch(/ · Les Lièvres$/);
      expect(t).not.toContain("Gazelle");
    }
    const former = { ...named, payload: { ...payload, named: false } };
    expect(notificationOf(former, now)).toMatchObject({ url: "/ligues/l1" });
    for (const t of texts(former)) expect(t).toMatch(/Gazelle.* · Les Lièvres$/);
  });

  it("tells the opening of the mercato with the end of the first round and the catalogue link (#1437)", () => {
    const due = { kind: "mercato_open", evening: "e", ref: "l1", manager_leagues: 2, payload: { ...league, league_name: "Les Lièvres", ends_at: "2026-11-11T20:00:00Z" } };
    expect(notificationOf(due, now)).toMatchObject({ url: "/manager/l1/catalogue", tag: "mercato_open-l1" });
    for (const t of texts(due)) expect(t).toMatch(/[Tt]our 1 jusqu'à 21 h.* · Les Lièvres$/);
    expect(texts(due)[0]).toBe("Les engagements sont ouverts | Mercato, tour 1 jusqu'à 21 h. Recrute tes athlètes · Les Lièvres");
  });

  it("tells the place in the main league on the evening and leads to its result (#1156)", () => {
    const recap = (p: object) => ({
      kind: "recap",
      evening: "2026-11-11",
      payload: {
        points: 9,
        finals: 2,
        rank: 40,
        players: 120,
        competition_slug: "meeting-paris",
        league_id: "l1",
        league_name: "Les Lièvres",
        league_event_slug: "800m-h",
        league_rank: 2,
        league_players: 8,
        ...p,
      },
      prediction_leagues: 2,
    });
    expect(notificationOf(recap({}))).toMatchObject({ url: "/", tag: "recap-2026-11-11" });
    for (const t of texts(recap({}))) expect(t).toMatch(/9 pts.*\| 2e sur 8 ce soir.* · Les Lièvres$/);
    expect(texts(recap({})).some((t) => t.includes("Médaille d'argent"))).toBe(true);
    for (const t of texts(recap({}))) expect(t).not.toContain("40e");
    expect(texts(recap({ league_rank: 1 }))[0]).toBe(
      "À l'affichage : 1er, 9 pts | 1er sur 8 ce soir, 2 finales. Le speaker ne cite que toi · Les Lièvres",
    );
    for (const t of texts(recap({ league_rank: 1 }))) expect(t).toMatch(/9 pts.*\| 1er sur 8/);
    for (const t of texts(recap({ league_rank: 6 }))) expect(t).toMatch(/\| 6e sur 8/);
    for (const t of texts(recap({ points: 0, league_rank: 1 }))) {
      expect(t).toContain("0 pt");
      expect(t).toContain("| 1er sur 8");
    }
    expect(texts(recap({ points: 0, league_rank: 1 }))[0]).toMatch(/^NM : aucune marque \| .*aucun essai mesuré/);
    for (const { body } of notificationVariants({ ...recap({}), prediction_leagues: 1 }, now).variants)
      expect(body).not.toContain("Les Lièvres");
  });

  it("keeps the place in the competition without a league, and opens the home (#1156, #2319)", () => {
    const due = {
      kind: "recap",
      evening: "e",
      payload: { points: 9, finals: 2, rank: 4, players: 120, competition_slug: "m", league_id: null, league_name: null, league_event_slug: null, league_rank: null, league_players: null },
    };
    // The home holds « Partager ma soirée ».
    expect(notificationOf(due).url).toBe("/");
    for (const t of texts(due)) expect(t).toMatch(/\| 4e sur 120, 2 finales\. /);
  });

  it("tells a lineup not validated with its competition and the time left", () => {
    const due = {
      kind: "lineup",
      evening: "e",
      ref: "l1:c1",
      manager_leagues: 2,
      payload: { ...league, league_name: "Les Lièvres", competition_slug: "meeting-paris", competition_name: "Meeting de Paris", lock_at: at(45) },
    };
    expect(notificationOf(due, now)).toMatchObject({ url: "/manager/l1/alignement/meeting-paris", tag: "lineup-l1:c1" });
    expect(texts(due)[0]).toBe(
      "DNS : ton équipe n'est pas alignée | Meeting de Paris : pas d'équipe, pas de départ. Verrou dans 45 min · Les Lièvres",
    );
    for (const t of texts(due)) {
      expect(t).toContain("45 min");
      expect(t).toContain("Meeting de Paris");
      expect(t).toMatch(/ · Les Lièvres$/);
    }
  });

  it("tells a head-to-head won, lost, drawn, and a rout when the winner has half as much again", () => {
    const due = (my: number, their: number) => ({
      kind: "duel_over",
      evening: "e",
      ref: "l1:3",
      payload: { ...duel, round: 3, opponent: "Gazelle", my_score: my, their_score: their },
    });
    expect(notificationOf(due(2310, 1980))).toMatchObject({ url: "/manager/l1/confrontation/3/u9", tag: "duel_over-l1:3" });
    expect(texts(due(2310, 1980))[0]).toBe(
      "Victoire 2310-1980 contre Gazelle | Journée 3. Ton dos, c'est tout ce que Gazelle a vu",
    );
    // The opponent left the league since (#2954): no pseudo any more.
    const gone = { ...due(42, 38), payload: { ...due(42, 38).payload, opponent: null } };
    expect(texts(gone)[0]).toBe(
      "Victoire 42-38 contre Joueur parti | Journée 3. Ton dos, c'est tout ce que Joueur parti a vu",
    );
    for (const t of texts(due(2310, 1980))) expect(t).toMatch(/^Victoire 2310-1980.*Journée 3\..*Gazelle/);
    for (const t of texts(due(1980, 2310))) expect(t).toMatch(/^Défaite 1980-2310.*Journée 3\..*Gazelle/);
    for (const t of texts(due(40, 40))) expect(t).toMatch(/^(Ex aequo|Photo-finish :|Égalité) 40-40.*Journée 3\./);
    for (const t of texts(due(40, 40))) expect(t).toContain("Gazelle");
    for (const t of texts(due(52, 18))) expect(t).toMatch(/(Large victoire|avance|Victoire) .*52-18.*Gazelle/);
    for (const t of texts(due(18, 52))) expect(t).toMatch(/(Lourde défaite|retard|Défaite) .*18-52.*Gazelle/);
    for (const t of texts(due(5, 4))) expect(t).toMatch(/^Victoire 5-4/);
    expect(texts(due(52, 18))[0]).toBe("Large victoire 52-18 | Journée 3. Un tour d'avance sur Gazelle à l'arrivée");
    expect(texts(due(18, 52))[0]).toBe("Lourde défaite 18-52 | Journée 3. Gazelle te prend un tour entier");
    expect(texts(due(40, 40))[0]).toBe("Ex aequo 40-40 | Journée 3. Même chrono que Gazelle, au millième");
    for (const t of texts(due(3, 0))) expect(t).toMatch(/(Large victoire|avance|Victoire) .*3-0/);
    expect(texts(due(3, 0)).some((t) => t.startsWith("Large victoire 3-0"))).toBe(true);
  });

  it("tells who reacted to my moment, and how many others", () => {
    const due = (count: number) => ({
      kind: "moment_reaction",
      evening: "e",
      payload: { ...league, count, pseudo: "Gazelle" },
    });
    expect(notificationOf(due(3))).toMatchObject({ url: "/ligues/l1?onglet=fil", tag: "moment_reaction" });
    for (const t of texts(due(3))) expect(t).toContain("Gazelle +2 ont réagi");
    for (const t of texts(due(1))) expect(t).toContain("Gazelle a réagi");
  });

  it("tells the reveal of a mercato round from my side: all, some, none, no bid, the end", () => {
    const due = (p: object) => ({ kind: "mercato_reveal", evening: "e", ref: "l1:2", payload: { ...reveal, round: 2, ...p } });
    expect(notificationOf(due({}))).toMatchObject({ url: "/manager/l1/tour/2", tag: "mercato_reveal-l1:2" });
    for (const t of texts(due({ won: 3, bids: 3 }))) expect(t).toMatch(/3 recrues sur 3/);
    for (const t of texts(due({ won: 0, bids: 3 }))) expect(t).toMatch(/0 recrue sur 3/);
    for (const t of texts(due({ won: 1, bids: 3 }))) expect(t).toMatch(/1 recrue sur 3/);
    const lost = { pseudo: "Gazelle", athlete: "Athlète Démo", diff: 3 };
    expect(texts(due({ lost }))[0]).toBe("Mercato : 2 recrues sur 4 | Gazelle te souffle Athlète Démo pour 3 cr. de plus");
    for (const t of texts(due({ lost }))) {
      expect(t).toMatch(/^Mercato : 2 recrues sur 4 \| /);
      for (const part of ["Gazelle", "Athlète Démo", "3 cr."]) expect(t).toContain(part);
    }
    for (const t of texts(due({ lost: { ...lost, diff: 0 } }))) expect(t).not.toMatch(/0 cr\./);
    for (const t of texts(due({ won: 0, bids: 0 }))) expect(t).toMatch(/[Tt]our 2/);
    for (const t of texts(due({ last: true }))) expect(t).toMatch(/\| 2 recrues sur 4 au dernier tour\. /);
    for (const t of texts(due({ last: true, won: 0, bids: 0 }))) expect(t).not.toContain("recrue");
  });

  it("tells each trash talk with the league, the place, the other player or the final", () => {
    const due = (p: object) => ({
      kind: "trash_talk",
      evening: "2026-11-11",
      payload: { ...league, league_name: "Les Lièvres", rank: 4, players: 8, ...p },
      prediction_leagues: 2,
    });
    expect(notificationOf(due({ trigger: "last" }))).toMatchObject({ url: "/ligues/l1", tag: "trash_talk-2026-11-11" });
    expect(texts(due({ trigger: "overtaken", other: "Gazelle", rank: 3 }))[0]).toBe(
      "Gazelle te passe à la corde | Te voilà 3e sur 8, Gazelle juste devant · Les Lièvres",
    );
    for (const t of texts(due({ trigger: "overtaken", other: "Gazelle" }))) expect(t).toMatch(/Gazelle.*4e sur 8.*Les Lièvres$/);
    for (const t of texts(due({ trigger: "overtook", other: "Gazelle" }))) expect(t).toMatch(/Gazelle.*4e sur 8.*Les Lièvres$/);
    for (const t of texts(due({ trigger: "last", rank: 8 }))) expect(t).toMatch(/\| 8e sur 8.*Les Lièvres$/);
    for (const t of texts(due({ trigger: "last", rank: 8 }))) expect(t).toContain("0 pt");
    const e800 = { slug: "800m-h", discipline: "800 m", gender: "M" };
    expect(texts(due({ trigger: "lone_miss", event: e800 }))[0]).toBe(
      "Témoin tombé : le tien | 800 m H : tout le monde avait le vainqueur, sauf toi · Les Lièvres",
    );
    for (const t of texts(due({ trigger: "lone_miss", event: e800 }))) expect(t).toMatch(/\| 800 m H : .*Les Lièvres$/);
    for (const t of texts(due({ trigger: "lone_find", event: e800 }))) expect(t).toMatch(/\| 800 m H : .*Les Lièvres$/);
  });

  it("tells a trophy won with its statuette, its place, its points and its league, and opens the profile", () => {
    const trophy = (p: object) => ({
      kind: "trophy",
      evening: "e",
      ref: "n1",
      payload: { ...league, season: 2026, metal: null, animal: null, points: null, ...p },
      prediction_leagues: 2,
    });
    const podium = texts(trophy({ trophy: "league", metal: "gold", animal: "guepard" }));
    expect(podium[0]).toBe(`La plus haute marche | Guépard d'or : 1er au classement final · ${LEAGUE}`);
    for (const t of podium) expect(t).toMatch(/1er au classement final.*Les Lièvres/);
    expect(texts(trophy({ trophy: "league", metal: "bronze", animal: "ours" }))[0]).toMatch(
      /^Troisième marche du podium \| Ours de bronze : 3e/,
    );
    const manager = texts(trophy({ trophy: "manager", metal: "silver" }));
    expect(manager[0]).toContain("Lièvre d'argent");
    // A Manager trophy counts the Manager leagues: one here, so no league name.
    for (const t of manager) expect(t).not.toContain(" · ");
    for (const t of texts(trophy({ trophy: "chrono", points: 84 }))) expect(t).toContain("84 pts");
    for (const t of texts(trophy({ trophy: "record", points: 212 }))) expect(t).toContain("212 pts");
    for (const t of texts(trophy({ trophy: "pentathlon", metal: "gold", league_name: "Mondiaux" }))) {
      expect(t).toMatch(/pentathlon/i);
      expect(t).toContain("Mondiaux");
      // The championship is not a league.
      expect(t).not.toContain(" · ");
    }
    const team = trophy({ trophy: "national_team", metal: "gold", league_name: "Mondiaux" });
    for (const t of texts(team)) {
      expect(t).toMatch(/Ma sélection/);
      expect(t).toContain("Mondiaux");
      expect(t).not.toContain(" · ");
    }
    const general = texts(
      trophy({ trophy: "general", metal: "bronze", league_id: null, league_name: null }),
    );
    for (const t of general) expect(t).toMatch(/Top 10/);
    expect(texts(trophy({ trophy: "witness", league_name: null }))[0]).toContain("Témoin d'or");
    expect(notificationVariants(trophy({ trophy: "witness" }), now)).toMatchObject({
      url: "/profil",
      tag: "trophy-n1",
    });
  });

  it("tells the competition whose programme is out", () => {
    const due = { competition_slug: "meeting-paris-2027", competition_name: "Meeting de Paris" };
    const v = programVariants(due);
    expect(v).toMatchObject({ url: "/competitions?competition=meeting-paris-2027", tag: "program-meeting-paris-2027" });
    for (const { body } of v.variants) expect(body).toContain("Meeting de Paris");
  });
});
