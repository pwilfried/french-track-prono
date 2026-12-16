import type { DisciplineFamily } from "@/domain/discipline";
import type { EventGender } from "@/domain/event";
import {
  isPredictionJoker,
  LINE_JOKERS,
  type LineJoker,
  type PredictionJoker,
} from "@/domain/league-jokers";
import { laterByCompetition, nextEvening } from "@/domain/my-evening";
import type { Podium } from "@/domain/podium-draft";
import {
  byEvening,
  pickHits,
  pickPlaces,
  scoreHeadline,
  type PickHit,
  type ScoreHeadline,
} from "@/domain/prediction-history";
import type { ScoreReason } from "@/domain/scoring";

/** A final, as the « Mes pronos » space shows it (#1347). */
export type MyFinal = {
  eventId: string;
  eventSlug: string;
  competitionSlug: string;
  competitionName: string;
  discipline: string;
  gender: EventGender;
  /** The family of its discipline, for its animal (#1445); null when unknown. */
  family: DisciplineFamily | null;
  startsAt: string;
  lockAt: string;
};

/** An athlete of the start list: its name, and its official rank once the result is in. */
export type StartListAthlete = { athleteId: string; name: string; rank: number | null };

/** One podium of mine not scored yet, with the start list of its event and my jokers on it. */
export type PlacedRow = {
  final: MyFinal;
  podium: Podium;
  athletes: StartListAthlete[];
  jokers: string[];
};

/** One podium of mine with its points: the reasons, and what each line joker made of it. */
export type ScoredRow = PlacedRow & {
  points: number;
  reasons: ScoreReason[];
  jokerPoints: Partial<Record<LineJoker, number>>;
};

/** A podium never scored leaves « Posés » this many days after its event started. */
export const PLACED_SINCE_DAYS = 7;

/**
 * Port: the « Mes pronos » space (#1347), one read for each chip, the player's own predictions
 * only (row level security). Real adapter = Supabase (the player's session), fake = in memory.
 */
export interface MyPredictionsReader {
  /** The finals still open where the player has no podium, the first to lock first. */
  toDo(userId: string): Promise<MyFinal[]>;
  /**
   * The slugs of the competitions of the player's own leagues (#1738), possibly repeated when
   * two leagues share one. Only the leagues the player is in: row level security hides the rest.
   */
  leagueCompetitionSlugs(userId: string): Promise<string[]>;
  /**
   * The player's podiums whose points are not computed yet, the first to start first: those of
   * the events started less than {@link PLACED_SINCE_DAYS} days ago.
   */
  placed(userId: string): Promise<PlacedRow[]>;
  /** The player's scored podiums, the latest first; `competitionSlug` null for every competition. */
  scored(
    userId: string,
    page: { competitionSlug: string | null; offset: number; limit: number },
  ): Promise<ScoredRow[]>;
}

/**
 * The finals to predict (« À faire », #1738): the open finals of the competitions of the player's
 * leagues, each once; without a league, the next evening only. Every other final stays playable
 * from the « Compétitions » tab, and counts in the general ranking.
 */
export function getMyPredictionsToDo(ports: { reader: MyPredictionsReader }) {
  return {
    async execute(input: { userId: string; now?: Date }): Promise<MyFinal[]> {
      const now = input.now ?? new Date();
      const [finals, slugs] = await Promise.all([
        ports.reader.toDo(input.userId),
        ports.reader.leagueCompetitionSlugs(input.userId),
      ]);
      const open = finals.filter((f) => Date.parse(f.lockAt) > now.getTime());
      if (slugs.length > 0) {
        const mine = new Set(slugs);
        return open.filter((f) => mine.has(f.competitionSlug));
      }
      const tonight = nextEvening(open, now);
      const ids = new Set(tonight?.finals.map((f) => f.eventId));
      return open.filter((f) => ids.has(f.eventId));
    },
  };
}

/** A final of the next evening, with whether my podium is on it. */
export type EveningFinal = MyFinal & { placed: boolean };

/** The next evening of « À jouer » (#1445). */
export type MyEvening = {
  competitionSlug: string;
  competitionName: string;
  /** The competition day, YYYY-MM-DD. */
  day: string;
  finals: EveningFinal[];
  /** When its first final locks. */
  firstLockAt: string;
};

/** A competition of « Plus tard » (#1445), with its finals to do. */
export type LaterCompetition = {
  competitionSlug: string;
  competitionName: string;
  firstDay: string;
  lastDay: string;
  finals: MyFinal[];
};

export type MyToPlay = { evening: MyEvening | null; later: LaterCompetition[]; total: number };

/**
 * « À jouer » (#1445), from the two reads « Mes pronos » already makes (to do, placed): the next
 * evening with its finals, mine and to do; then the other finals to do by competition; the count
 * of every final to do.
 */
export function myToPlay(toDo: MyFinal[], placed: MyFinal[], now: Date): MyToPlay {
  const found = nextEvening(
    [
      ...toDo.map((f): EveningFinal => ({ ...f, placed: false })),
      ...placed.map((f): EveningFinal => ({ ...f, placed: true })),
    ],
    now,
  );
  const tonight = new Set(found?.finals.map((f) => f.eventId));
  const later = laterByCompetition(toDo.filter((f) => !tonight.has(f.eventId)));
  return {
    evening: found && {
      competitionSlug: found.competitionSlug,
      competitionName: found.finals[0]!.competitionName,
      day: found.day,
      finals: found.finals,
      firstLockAt: found.finals.map((f) => f.lockAt).sort()[0]!,
    },
    later: later.map((g) => ({ ...g, competitionName: g.finals[0]!.competitionName })),
    total: toDo.length,
  };
}

/** One pick of my podium: the athlete's name (null for « autre athlète »), how it turned out. */
export type MyPick = { name: string | null; hit: PickHit; place: number | null };

export type MyPlacedPrediction = MyFinal & { picks: MyPick[]; jokers: PredictionJoker[] };

const jokersOf = (kinds: string[]) => [...new Set(kinds)].filter(isPredictionJoker);

function picksOf(row: PlacedRow): MyPick[] {
  const nameOf = new Map(row.athletes.map((a) => [a.athleteId, a.name]));
  const results = row.athletes.flatMap((a) =>
    a.rank === null ? [] : [{ athleteId: a.athleteId, rank: a.rank }],
  );
  const hits = pickHits(row.podium, results);
  const places = pickPlaces(row.podium, results);
  return [row.podium.first, row.podium.second, row.podium.third].map((id, i) => ({
    name: nameOf.get(id) ?? null,
    hit: hits[i]!,
    place: places[i]!,
  }));
}

/** My podiums not scored yet (« Posés »), grouped by evening. */
export function getMyPlacedPredictions(ports: { reader: MyPredictionsReader }) {
  return {
    async execute(input: { userId: string }) {
      const rows = await ports.reader.placed(input.userId);
      return byEvening(
        rows.map((row): MyPlacedPrediction => ({
          ...row.final,
          picks: picksOf(row),
          jokers: jokersOf(row.jokers),
        })),
      );
    },
  };
}

/** A joker played on a scored podium, with the points it made of it when it changes them. */
export type MyPlayedJoker = { joker: PredictionJoker; points: number | null };

export type MyScoredPrediction = MyFinal & {
  picks: MyPick[];
  points: number;
  headline: ScoreHeadline;
  jokers: MyPlayedJoker[];
};

/** How many scored podiums a page of « Corrigés » shows. */
export const SCORED_PAGE_SIZE = 20;

/**
 * My scored podiums (« Corrigés »), the latest first, grouped by evening with the total of each,
 * one page at a time (`page` from 1); `more` when an older page exists.
 */
export function getMyScoredPredictions(ports: { reader: MyPredictionsReader }) {
  return {
    async execute(input: { userId: string; competitionSlug: string | null; page: number }) {
      const page = Math.max(1, Math.floor(input.page));
      // One more line than the page tells whether an older page exists.
      const rows = await ports.reader.scored(input.userId, {
        competitionSlug: input.competitionSlug,
        offset: (page - 1) * SCORED_PAGE_SIZE,
        limit: SCORED_PAGE_SIZE + 1,
      });
      const lines = rows.slice(0, SCORED_PAGE_SIZE).map((row): MyScoredPrediction => ({
        ...row.final,
        picks: picksOf(row),
        points: row.points,
        headline: scoreHeadline(row.reasons),
        jokers: jokersOf(row.jokers).map((joker) => ({
          joker,
          points: (LINE_JOKERS as readonly string[]).includes(joker)
            ? (row.jokerPoints[joker as LineJoker] ?? null)
            : null,
        })),
      }));
      return {
        evenings: byEvening(lines).map((evening) => ({
          ...evening,
          total: evening.lines.reduce((sum, line) => sum + line.points, 0),
        })),
        more: rows.length > SCORED_PAGE_SIZE,
      };
    },
  };
}
