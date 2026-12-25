import { competitionDay, daysBetween } from "./competition";
import { PENTATHLON_SIZE } from "./pentathlon";

/**
 * The card of the championship games on the home (#2345, boards/2098 overviews 11 to 14): one line
 * per game, only while something is left to do or a result is less than 24 hours old.
 */

export type HomeGame = "nationalTeam" | "pentathlon";

type Standing = { points: number; rank: number; players: number };

/** What the signed-in player has in the games of one championship; null: no such game to show. */
export type ChampionshipHomeFacts = {
  slug: string;
  name: string;
  nationalTeam: {
    lockAt: string;
    picked: number;
    size: number;
    /** The last announcement of the real selection, with the player's place then. */
    announcement: (Standing & { at: string; going: number }) | null;
    /** Once the championship is over; `endsOn` is its last day (YYYY-MM-DD). */
    final: (Standing & { endsOn: string }) | null;
  } | null;
  pentathlon: {
    lockAt: string;
    answered: number;
    /** Once the final ranking is computed. */
    final: (Standing & { rankedAt: string }) | null;
  } | null;
};

export type HomeGameLine =
  | { game: HomeGame; kind: "todo"; done: number; size: number; lockAt: string }
  | (Standing & { game: "nationalTeam"; kind: "announced"; going: number; picked: number })
  | (Standing & { game: HomeGame; kind: "final" });

export type ChampionshipHomeCard = { slug: string; name: string; lines: HomeGameLine[] };

const FRESH_MS = 24 * 3_600_000;
const isFresh = (at: string, now: Date) => now.getTime() - Date.parse(at) < FRESH_MS;

const todo = (
  game: HomeGame,
  done: number,
  size: number,
  lockAt: string,
  now: Date,
): HomeGameLine | null =>
  done < size && Date.parse(lockAt) > now.getTime()
    ? { game, kind: "todo", done, size, lockAt }
    : null;

function nationalTeamLine(
  game: NonNullable<ChampionshipHomeFacts["nationalTeam"]>,
  now: Date,
): HomeGameLine | null {
  const { final, announcement, picked, size, lockAt } = game;
  // The day after the last one, as the competition day counts it.
  if (final && daysBetween(final.endsOn, competitionDay(now.toISOString())) === 1) {
    const { points, rank, players } = final;
    return { game: "nationalTeam", kind: "final", points, rank, players };
  }
  if (announcement && isFresh(announcement.at, now)) {
    const { going, points, rank, players } = announcement;
    return { game: "nationalTeam", kind: "announced", going, picked, points, rank, players };
  }
  return todo("nationalTeam", picked, size, lockAt, now);
}

function pentathlonLine(
  game: NonNullable<ChampionshipHomeFacts["pentathlon"]>,
  now: Date,
): HomeGameLine | null {
  const { final, answered, lockAt } = game;
  if (final && isFresh(final.rankedAt, now)) {
    const { points, rank, players } = final;
    return { game: "pentathlon", kind: "final", points, rank, players };
  }
  return todo("pentathlon", answered, PENTATHLON_SIZE, lockAt, now);
}

/** When the first thing left to do locks; after every lock for a card of results only. */
const urgency = ({ lines }: ChampionshipHomeCard) =>
  Math.min(
    Number.MAX_SAFE_INTEGER,
    ...lines.flatMap((l) => (l.kind === "todo" ? [Date.parse(l.lockAt)] : [])),
  );

/**
 * One card, named after its championship: the one that locks first when several have something to
 * show. « Ma sélection » comes first, as on the competition page. Null: neither card nor title.
 */
export function championshipHomeCard(
  championships: readonly ChampionshipHomeFacts[],
  now: Date,
): ChampionshipHomeCard | null {
  const cards = championships.map(({ slug, name, nationalTeam, pentathlon }) => ({
    slug,
    name,
    lines: [
      nationalTeam && nationalTeamLine(nationalTeam, now),
      pentathlon && pentathlonLine(pentathlon, now),
    ].filter((line): line is HomeGameLine => line !== null),
  }));
  return cards.filter((c) => c.lines.length > 0).sort((a, b) => urgency(a) - urgency(b))[0] ?? null;
}
