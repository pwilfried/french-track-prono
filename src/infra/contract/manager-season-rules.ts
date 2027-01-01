import fc from "fast-check";

import type { ManagerScoringSheet } from "@/application/manager-scores";
import type { ManagerJokerPlay } from "@/domain/manager-jokers";
import type { ManagerBonus } from "@/domain/manager-rules";
import type { CompetitionPerformance, ScoringLineup } from "@/domain/manager-score";
import type { RecordFlag } from "@/domain/performance";

/**
 * A whole Manager season drawn at random, and its points counted apart (#2365): from the rules as
 * the players read them (docs/decisions/french-track-manager.md, §3 to 7), never with the
 * functions of the app. Four players, home and away, so six head-to-heads and a bonus matchday.
 */
export const SEASON_PLAYERS = ["p1", "p2", "p3", "p4"] as const;
export const SEASON_BONUSES: Record<ManagerBonus, number> = {
  first: 10,
  second: 6,
  third: 3,
  personal_best: 5,
  season_best: 3,
  national_record: 10,
  area_record: 15,
  world_record: 25,
};
const DIVISOR = 10;

/** One discipline per family; the women's World Athletics 2025 tables: factor × (mark + shift)² + offset. */
const EVENTS = [
  {
    family: "sprint",
    discipline: "100 m",
    unit: "time",
    table: [9.92, -22, 0],
    marks: [1060, 1260],
  },
  {
    family: "distance",
    discipline: "800 m",
    unit: "time",
    table: [0.0688, -250, 0],
    marks: [11500, 13500],
  },
  {
    family: "field",
    discipline: "Saut en longueur",
    unit: "distance",
    table: [1.966, 49.24, -5000],
    marks: [580, 720],
  },
] as const;
type SeasonEvent = (typeof EVENTS)[number];

/** Each player has four athletes per family: « p1-sprint-1 » to « p1-sprint-4 ». */
export const seasonAthletes = SEASON_PLAYERS.flatMap((player) =>
  EVENTS.flatMap((event) =>
    [1, 2, 3, 4].map((n) => ({ id: `${player}-${event.family}-${n}`, player, event })),
  ),
);
type Athlete = (typeof seasonAthletes)[number];
const athleteOf = (id: string) => seasonAthletes.find((a) => a.id === id)!;

/** What an athlete did in a round; `mark` in hundredths, null for a finisher without a mark. */
type Run = {
  status: "ok" | "dns" | "dnf" | "dq";
  mark: number | null;
  place: number | null;
  records: RecordFlag[];
};
export type SeasonDay = {
  /** Null: the player lined nobody up. */
  sheets: Record<string, ScoringLineup | null>;
  cards: Record<string, ManagerJokerPlay | null>;
  finals: Record<string, Run | null>;
  heats: Record<string, Run | null>;
};
export type Duel = { home: string; away: string };
export type ManagerSeason = {
  days: SeasonDay[];
  /** The head-to-heads of each matchday; none on the bonus one, the last. */
  duels: Duel[][];
  /** After the last matchday: the day corrected and its new finals. */
  correction: { day: number; finals: SeasonDay["finals"] };
};

const FIRST_LEG: Duel[][] = [
  [
    { home: "p1", away: "p2" },
    { home: "p3", away: "p4" },
  ],
  [
    { home: "p4", away: "p1" },
    { home: "p2", away: "p3" },
  ],
  [
    { home: "p1", away: "p3" },
    { home: "p4", away: "p2" },
  ],
];
const DUELS: Duel[][] = [
  ...FIRST_LEG,
  ...FIRST_LEG.map((day) => day.map(({ home, away }) => ({ home: away, away: home }))),
  [],
];

/**
 * A mark of the event, in hundredths. Over a minute, whole quarters of a second only: a mark equal
 * to the one it is judged on is followed apart (see the attack map).
 */
const quarter = (event: SeasonEvent, mark: number) =>
  event.discipline === "800 m" ? Math.round(mark / 25) * 25 : mark;
const markOf = (event: SeasonEvent) =>
  fc.integer({ min: event.marks[0], max: event.marks[1] }).map((mark) => quarter(event, mark));

const run = (event: SeasonEvent): fc.Arbitrary<Run> =>
  fc.oneof(
    {
      weight: 6,
      arbitrary: fc
        .record({
          status: fc.constant("ok" as const),
          mark: fc.option(markOf(event), { freq: 12 }),
          place: fc.option(fc.integer({ min: 1, max: 8 }), { freq: 8 }),
          records: fc.subarray<RecordFlag>(["pb", "sb", "nr", "ar", "wr"], { maxLength: 2 }),
        })
        // A finisher has a place or a mark.
        .map((r) => (r.mark === null && r.place === null ? { ...r, place: 8 } : r)),
    },
    {
      weight: 2,
      arbitrary: fc.record({
        status: fc.constantFrom("dns" as const, "dnf" as const, "dq" as const),
        mark: fc.constant(null),
        place: fc.constant(null),
        records: fc.constant<RecordFlag[]>([]),
      }),
    },
  );

const runs = (presence: number) =>
  fc
    .tuple(...seasonAthletes.map((a) => fc.option(run(a.event), { freq: presence })))
    .map((all) => Object.fromEntries(seasonAthletes.map((a, i) => [a.id, all[i]!])));

const place = ({ id, event }: Athlete) => ({
  athleteId: id,
  family: event.family,
  discipline: event.discipline,
});

/** Two starters per family, a bench of four in any order, substitutes and thresholds: a valid sheet. */
const sheet = (player: string): fc.Arbitrary<ScoringLineup> =>
  fc
    .tuple(
      ...EVENTS.map((event) =>
        fc.shuffledSubarray(
          seasonAthletes.filter((a) => a.player === player && a.event === event),
          { minLength: 4, maxLength: 4 },
        ),
      ),
    )
    .chain((families) => {
      const starters = families.flatMap((f) => f.slice(0, 2));
      return fc.record({
        starters: fc.constant(starters),
        bench: fc.shuffledSubarray(
          families.flatMap((f) => f.slice(2)),
          { minLength: 2, maxLength: 4 },
        ),
        designated: fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        thresholds: fc.tuple(
          ...starters.map((a) => fc.option(markOf(a.event).map((m) => m / 100))),
        ),
      });
    })
    .map(({ starters, bench, designated, thresholds }) => {
      const taken = new Set<string>();
      return {
        bench: bench.map(place),
        starters: starters.map((a, i) => {
          const substitute = designated[i]
            ? bench.find((b) => b.event === a.event && !taken.has(b.id))
            : undefined;
          if (substitute) taken.add(substitute.id);
          return {
            ...place(a),
            substituteId: substitute?.id ?? null,
            threshold: substitute ? (thresholds[i] ?? null) : null,
          };
        }),
      };
    });

const CARDS = [
  "captain",
  "false_start",
  "extended_bench",
  "coaching",
  "home_advantage",
  "personal_best",
] as const;

/** A card on a sheet, as the database takes it; null when it cannot go down. */
function cardOn(
  kind: (typeof CARDS)[number],
  mine: ScoringLineup | null,
  opponent: string,
  atHome: boolean,
  pick: number,
  record: number,
): ManagerJokerPlay | null {
  if (kind === "home_advantage") return atHome ? { kind, athleteId: null } : null;
  if (kind === "false_start") {
    const theirs = seasonAthletes.filter((a) => a.player === opponent);
    return { kind, athleteId: theirs[pick % theirs.length]!.id };
  }
  if (!mine) return null;
  const starter = mine.starters[pick % mine.starters.length]!;
  if (kind === "captain") return { kind, athleteId: starter.athleteId };
  if (kind === "personal_best") {
    const { event } = athleteOf(starter.athleteId);
    const [min, max] = event.marks;
    return {
      kind,
      athleteId: starter.athleteId,
      family: event.family,
      discipline: event.discipline,
      record: { value: quarter(event, min + (record % (max - min))) / 100, unit: event.unit },
    };
  }
  const sheeted = new Set([...mine.starters, ...mine.bench].map((a) => a.athleteId));
  const reserve = seasonAthletes.filter(
    (a) => a.player === athleteOf(starter.athleteId).player && !sheeted.has(a.id),
  );
  if (kind === "extended_bench") {
    const ninth = reserve[pick % Math.max(reserve.length, 1)];
    return ninth ? { kind, ...place(ninth) } : null;
  }
  const coached = reserve.find((a) => a.event.family === starter.family);
  return coached ? { kind, ...place(coached), replacedId: starter.athleteId } : null;
}

const day = (index: number) =>
  fc
    .record({
      sheets: fc.tuple(...SEASON_PLAYERS.map((p) => fc.option(sheet(p), { freq: 10 }))),
      picks: fc.array(fc.nat(1000), { minLength: 4, maxLength: 4 }),
      records: fc.array(fc.nat(1000), { minLength: 4, maxLength: 4 }),
      finals: runs(10),
      heats: runs(1),
    })
    .map((d) => ({ index, ...d }));

/** A season: each player plays each of the six cards once, in an order of their own. */
export const managerSeason: fc.Arbitrary<ManagerSeason> = fc
  .record({
    days: fc.tuple(...DUELS.map((_, i) => day(i))),
    hands: fc.tuple(
      ...SEASON_PLAYERS.map(() => fc.shuffledSubarray([...CARDS], { minLength: 6, maxLength: 6 })),
    ),
    corrected: fc.nat(DUELS.length - 1),
    finals: runs(10),
  })
  .map(({ days, hands, corrected, finals }) => ({
    duels: DUELS,
    correction: { day: corrected, finals },
    days: days.map((d): SeasonDay => {
      const sheets = Object.fromEntries(SEASON_PLAYERS.map((p, i) => [p, d.sheets[i]!]));
      const cards = Object.fromEntries(
        SEASON_PLAYERS.map((p, i) => {
          const duel = DUELS[d.index]!.find((x) => x.home === p || x.away === p);
          const opponent = duel && (duel.home === p ? duel.away : duel.home);
          const card = opponent
            ? cardOn(
                hands[i]![d.index]!,
                sheets[p]!,
                opponent,
                duel!.home === p,
                d.picks[i]!,
                d.records[i]!,
              )
            : null;
          return [p, card];
        }),
      );
      // Heats: none for an athlete judged on one mark (a threshold, a record to beat). Which of two
      // rounds then decides is followed apart (see the attack map).
      const judged = new Set([
        ...Object.values(sheets).flatMap((s) =>
          (s?.starters ?? []).filter((x) => x.threshold !== null).map((x) => x.athleteId),
        ),
        ...Object.values(cards).flatMap((c) => (c?.kind === "personal_best" ? [c.athleteId!] : [])),
      ]);
      const heats = Object.fromEntries(
        Object.entries(d.heats).map(([id, r]) => [id, judged.has(id) ? null : r]),
      );
      return { sheets, cards, finals: d.finals, heats };
    }),
  }));

/** « 11.05 », « 2:01.37 », « 6.84 »: a mark in hundredths, as the results sheet writes it. */
export function writtenMark(hundredths: number): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const minutes = Math.floor(hundredths / 6000);
  const seconds = Math.floor((hundredths % 6000) / 100);
  return minutes > 0
    ? `${minutes}:${two(seconds)}.${two(hundredths % 100)}`
    : `${Math.floor(hundredths / 100)}.${two(hundredths % 100)}`;
}
const writtenIn = (event: SeasonEvent, hundredths: number) =>
  event.unit === "time"
    ? writtenMark(hundredths)
    : `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, "0")}`;

/** The results of a matchday, as the admin enters them: finals, then heats. */
export function seasonPerformances(d: SeasonDay): CompetitionPerformance[] {
  return (["final", "series"] as const).flatMap((round) =>
    Object.entries(round === "final" ? d.finals : d.heats).flatMap(([athleteId, r]) => {
      if (!r) return [];
      const { event } = athleteOf(athleteId);
      return [
        {
          athleteId,
          discipline: event.discipline,
          sex: "F" as const,
          unit: event.unit,
          round,
          status: r.status,
          place: r.place,
          mark: r.mark === null ? null : writtenIn(event, r.mark),
          records: r.records,
        },
      ];
    }),
  );
}

/** The scoring sheet of a matchday for the league « L ». */
export function seasonScoringSheet(season: ManagerSeason, index: number): ManagerScoringSheet {
  const d = season.days[index]!;
  return {
    competitionId: `c${index}`,
    lockAt: "2026-07-10T16:00:00Z",
    indoor: false,
    participants: SEASON_PLAYERS.map((userId) => ({
      leagueId: "L",
      userId,
      bonuses: SEASON_BONUSES,
      tablesDivisor: DIVISOR,
      lineup: d.sheets[userId]!,
      joker: d.cards[userId]!,
    })),
    performances: seasonPerformances(d),
    duels: season.duels[index]!.map((x) => ({ leagueId: "L", homeId: x.home, awayId: x.away })),
  };
}

// ---- The points, counted apart ----

const RECORD_POINTS: Record<RecordFlag, number> = { pb: 5, sb: 3, nr: 10, ar: 15, wr: 25 };

/** What a round is worth: the tables divided by ten, the place (in a final only), the records. */
function worth(athleteId: string, r: Run, final: boolean): number {
  if (r.status !== "ok") return 0;
  const [factor, shift, offset] = athleteOf(athleteId).event.table;
  const table = r.mark === null ? 0 : Math.floor(factor * (r.mark / 100 + shift) ** 2 + offset);
  const podium = final ? ([0, 10, 6, 3][r.place ?? 0] ?? 0) : 0;
  return Math.floor(table / 10) + podium + r.records.reduce((sum, x) => sum + RECORD_POINTS[x], 0);
}

/** The best round of an athlete, its points and its mark (null: nobody saw a mark). */
function result(d: SeasonDay, id: string): { points: number; mark: number | null } {
  const final = d.finals[id];
  const heat = d.heats[id];
  const rounds = [
    ...(final ? [{ points: worth(id, final, true), mark: final.mark }] : []),
    ...(heat ? [{ points: worth(id, heat, false), mark: heat.mark }] : []),
  ].sort((a, b) => b.points - a.points);
  return rounds[0] ?? { points: 0, mark: null };
}

const beats = (event: SeasonEvent, mark: number, other: number) =>
  event.unit === "time" ? mark < other : mark > other;

/** Who counts for each place of a team: the athlete, their points, and whether they came in. */
type Counted = { id: string; points: number; cameIn: boolean };

function teamOf(d: SeasonDay, player: string): Counted[] | null {
  const written = d.sheets[player];
  if (!written) return null;
  const card = d.cards[player];
  const places = written.starters.map((s) =>
    card?.kind === "coaching" && card.replacedId === s.athleteId
      ? { id: card.athleteId!, substitute: s.substituteId, threshold: null }
      : { id: s.athleteId, substitute: s.substituteId, threshold: s.threshold },
  );
  if (card?.kind === "extended_bench") {
    places.push({ id: card.athleteId!, substitute: null, threshold: null });
  }
  const waiting = written.bench.map((b) => b.athleteId);
  return places.map(({ id, substitute, threshold }) => {
    const own = result(d, id);
    const { event } = athleteOf(id);
    const ready = waiting.filter((b) => result(d, b).mark !== null);
    const planned = ready.find((b) => b === substitute);
    let comesIn: string | undefined;
    if (own.mark === null) comesIn = planned ?? ready.find((b) => athleteOf(b).event === event);
    else if (threshold !== null && beats(event, threshold, own.mark / 100)) comesIn = planned;
    if (!comesIn) return { id, points: own.points, cameIn: false };
    waiting.splice(waiting.indexOf(comesIn), 1);
    return { id: comesIn, points: result(d, comesIn).points, cameIn: true };
  });
}

/** The points of a player on a matchday, athlete by athlete, then the cards of the head-to-head. */
export function countedApart(season: ManagerSeason, index: number, player: string) {
  const d = season.days[index]!;
  const team = teamOf(d, player);
  const athletes = (team ?? []).map((a) => `${a.id}:${a.points}`).sort();
  if (!team) return { total: 0, athletes };
  const duel = season.duels[index]!.find((x) => x.home === player || x.away === player);
  const card = duel ? d.cards[player]! : null;
  const against = duel ? d.cards[duel.home === player ? duel.away : duel.home]! : null;
  let total = 0;
  for (const a of team) {
    let points = a.points;
    if (!a.cameIn && card?.athleteId === a.id) {
      const mark = result(d, a.id).mark;
      if (card.kind === "captain") points *= 2;
      if (
        card.kind === "personal_best" &&
        mark !== null &&
        beats(athleteOf(a.id).event, mark / 100, card.record!.value)
      ) {
        points *= 2;
      }
    }
    if (against?.kind === "false_start" && against.athleteId === a.id)
      points = Math.floor(points / 2);
    total += points;
  }
  if (card?.kind === "home_advantage") total += Math.floor(total * 0.05);
  return { total, athletes };
}

/** The table of the season, « player:points:difference:scored », first first. */
export function tableApart(season: ManagerSeason): string[] {
  const rows = SEASON_PLAYERS.map((player) => {
    const row = { player, points: 0, wins: 0, scored: 0, conceded: 0 };
    season.duels.forEach((duels, i) => {
      const duel = duels.find((x) => x.home === player || x.away === player);
      if (!duel) return;
      const mine = countedApart(season, i, player).total;
      const theirs = countedApart(season, i, duel.home === player ? duel.away : duel.home).total;
      row.scored += mine;
      row.conceded += theirs;
      if (mine > theirs) row.wins += 1;
      row.points += mine > theirs ? 3 : mine === theirs ? 1 : 0;
    });
    return row;
  });
  return rows
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.wins - a.wins ||
        b.scored - b.conceded - (a.scored - a.conceded) ||
        b.scored - a.scored,
    )
    .map((r) => `${r.player}:${r.points}:${r.scored - r.conceded}:${r.scored}`);
}

/** The season once the admin corrected a result after its end. */
export const correctedSeason = (season: ManagerSeason): ManagerSeason => ({
  ...season,
  days: season.days.map((d, i) =>
    i === season.correction.day ? { ...d, finals: season.correction.finals } : d,
  ),
});
