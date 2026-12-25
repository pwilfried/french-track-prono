import type { MembershipPeriods } from "@/domain/league";
import type { LeagueFamilyRule } from "@/domain/league-families";
import { PSEUDO_MAX_LENGTH } from "@/domain/profile";
import { competitionSeason, seasonOver, seasonsToDraw } from "@/domain/season";
import {
  championshipTrophies,
  competitionOver,
  freshTrophies,
  generalTrophies,
  leagueOver,
  leagueSeason,
  leagueTrophies,
  managerTrophies,
  trophyMoments,
  trophyShelves,
  witnessTrophies,
  type FinishedChampionshipGame,
  type FinishedManagerLeague,
  type SeasonCompetition,
  type Trophy,
  type TrophyMoment,
  type TrophyShelf,
} from "@/domain/trophies";

import { UseCaseError } from "./errors";
import { publishSeasonMoments, type GameMomentRepository } from "./game-moments";
import type { LeagueJokerPlay } from "./league-jokers";
import {
  leagueLines,
  linesOf,
  withLeagueJokers,
  type RankingLine,
  type RankingRepository,
} from "./rankings";
import type { SeasonRepository } from "./season";

/** A predictions league as the trophies need it. */
export type TrophyLeague = {
  id: string;
  name: string;
  /** `countedEvents`: the predictions each member added to the league (#1068). */
  members: ({ userId: string; countedEvents?: string[] } & MembershipPeriods)[];
  /** Its competitions, with when each entered the league (#614; null: from the start). */
  competitions: (SeasonCompetition & { addedAt: string | null })[];
  families: LeagueFamilyRule[];
  /** The jokers played in the league (#1114), counted like in its ranking; absent: none. */
  jokerPlays?: LeagueJokerPlay[];
  /** Closed by its admin (#1200): its ranking is final, even before its last competition. */
  closed?: boolean;
};

/** Everything the trophies of a season are drawn from, but the score lines. */
export type SeasonFacts = {
  /** The FrenchTrack account of the Témoin d'or; null when the admin set none. */
  witnessId: string | null;
  /** The competitions ending in the season. */
  competitions: SeasonCompetition[];
  /** The predictions leagues with a competition in the season, with only those (#1200). */
  leagues: TrophyLeague[];
  /** The Manager seasons that ended in the season, Paris time. */
  manager: FinishedManagerLeague[];
  /** The pentathlons of the season whose final ranking is computed (#2341). Absent: none. */
  pentathlons?: FinishedChampionshipGame[];
  /**
   * « Ma sélection » of the season (#2344), with who is first so far: drawn once `endsOn`, the last
   * day of the championship, is over. Absent: none.
   */
  nationalTeams?: (FinishedChampionshipGame & { endsOn: string })[];
  /**
   * The players the admin excluded from a ranking of the season (#1316): from a league's
   * (`leagueId`) or the general one (null). Absent: none.
   */
  exclusions?: RankingExclusion[];
};

/** A player out of a ranking of the season (#1316); `leagueId` null: the general ranking. */
export type RankingExclusion = { userId: string; leagueId: string | null };

/**
 * What a draw announces (#1134): the moments of the league feeds, and the fresh trophies, each
 * notified to its winner. The same announcement made twice is kept once.
 */
export type TrophyAnnouncements = { moments: TrophyMoment[]; news: Trophy[] };

/**
 * Port: the season trophies (#822). Real adapter = Supabase (the admin draws them, every player
 * reads their own and those of the players of their leagues), fake = in memory.
 */
export interface TrophyRepository {
  /** Admin only: throws NOT_ADMIN otherwise. */
  seasonFacts(season: number): Promise<SeasonFacts>;
  /** Admin only: every trophy of the season, all players. */
  seasonTrophies(season: number): Promise<Trophy[]>;
  /**
   * Admin only: replaces every trophy of the season and publishes the announcements, in one go.
   * A trophy kept keeps its row.
   */
  replaceSeason(
    season: number,
    trophies: Trophy[],
    announcements: TrophyAnnouncements,
  ): Promise<void>;
  /** The trophies of a player, any season. */
  ofPlayer(userId: string): Promise<Trophy[]>;
  /** The player's own trophies not celebrated yet (#1135); those won before it count as seen. */
  unseen(userId: string): Promise<Trophy[]>;
  /** The signed-in player has closed the celebration: their trophies count as seen, only theirs. */
  markSeen(): Promise<void>;
  /** Admin only: the pseudo of the FrenchTrack account, null when none is set. */
  witness(): Promise<string | null>;
  /** Admin only: an empty pseudo sets none. */
  setWitness(pseudo: string): Promise<"saved" | "cleared" | "unknown">;
}

/**
 * The lines of a league's ranking for the season, as its podium is drawn: its competitions only,
 * the members `ranked` (those excluded left out, #1316), its families and its jokers.
 */
export function seasonLeagueLines(
  league: TrophyLeague,
  lines: RankingLine[],
  ranked: TrophyLeague["members"],
): RankingLine[] {
  return withLeagueJokers(
    leagueLines(
      lines.filter((l) => league.competitions.some((c) => c.slug === l.competitionSlug)),
      {
        members: ranked,
        families: league.families,
        competitionAddedAt: Object.fromEntries(
          league.competitions.flatMap((c) => (c.addedAt ? [[c.slug, c.addedAt]] : [])),
        ),
      },
    ),
    league.jokerPlays ?? [],
    ranked,
  );
}

/**
 * Draws the trophies of a season and replaces them (#822): the podium and the feats of each
 * finished predictions league, the Manager podiums, the winners of the championship games, the Témoin d'or of each finished competition
 * and, once the season is over, the laurels of the general ranking. The season is the athletics
 * one (#1225), with the cutover of the game. Can be run again at any time:
 * the season's trophies are replaced, never duplicated. The fresh ones (absent before, or now in
 * another metal) are announced (#1134): in the feed of their league, and to their winner. A season
 * over also publishes its podium and its club in « Dans tout le jeu » (#1992).
 */
export function awardSeasonTrophies(ports: {
  trophies: TrophyRepository;
  ranking: RankingRepository;
  seasons: SeasonRepository;
  /** YYYY-MM-DD, Paris time. */
  today: () => string;
  /** The big moments of the game (#1992): a season over publishes its podium. Absent: none. */
  gameMoments?: GameMomentRepository;
}) {
  return {
    async execute(input: { season: number }): Promise<{ trophies: Trophy[]; fresh: Trophy[] }> {
      const today = ports.today();
      const cutover = await ports.seasons.cutover();
      const before = await ports.trophies.seasonTrophies(input.season);
      const facts = await ports.trophies.seasonFacts(input.season);
      const finished = facts.leagues.filter((l) => l.closed || leagueOver(l.competitions, today));
      const ofSeason = facts.competitions.filter(
        (c) => competitionSeason(c, cutover) === input.season && competitionOver(c, today),
      );
      const slugs = [
        ...new Set([...ofSeason, ...finished.flatMap((l) => l.competitions)].map((c) => c.slug)),
      ];
      const lines = await linesOf(ports.ranking, slugs);
      // A player excluded from a ranking of the season (#1316) is out of its podium and feats.
      const excluded = (userId: string, leagueId: string | null) =>
        (facts.exclusions ?? []).some((x) => x.userId === userId && x.leagueId === leagueId);

      const trophies = [
        ...finished.flatMap((league) => {
          const ranked = league.members.filter((m) => !excluded(m.userId, league.id));
          return leagueTrophies({
            id: league.id,
            name: league.name,
            season: leagueSeason(league.competitions, cutover),
            memberIds: ranked.map((m) => m.userId),
            competitions: league.competitions,
            lines: seasonLeagueLines(league, lines, ranked),
          });
        }),
        ...facts.manager.flatMap((league) => managerTrophies(league, cutover)),
        ...(facts.pentathlons ?? []).flatMap((p) =>
          championshipTrophies("pentathlon", input.season, p),
        ),
        ...(facts.nationalTeams ?? [])
          .filter((g) => competitionOver({ slug: g.competitionId, endsOn: g.endsOn }, today))
          .flatMap((g) => championshipTrophies("national_team", input.season, g)),
        ...witnessTrophies(
          input.season,
          facts.witnessId,
          ofSeason.map((c) => ({ lines: lines.filter((l) => l.competitionSlug === c.slug) })),
        ),
        ...(seasonOver(input.season, today, cutover)
          ? generalTrophies(
              input.season,
              lines.filter(
                (l) =>
                  ofSeason.some((c) => c.slug === l.competitionSlug) && !excluded(l.userId, null),
              ),
            )
          : []),
      ].filter((t) => t.season === input.season);
      const fresh = freshTrophies(before, trophies);
      await ports.trophies.replaceSeason(input.season, trophies, {
        moments: trophyMoments(fresh, trophies, before),
        news: fresh,
      });
      if (ports.gameMoments && seasonOver(input.season, today, cutover)) {
        await publishSeasonMoments({
          gameMoments: ports.gameMoments,
          seasons: ports.seasons,
        }).execute({ season: input.season });
      }
      return { trophies, fresh };
    },
  };
}

/**
 * The daily draw (#1134): the trophies of the current season and, in the month after the cutover,
 * of the one just over, with the rules of awardSeasonTrophies. Run twice, it neither duplicates nor announces
 * anything again.
 */
export function awardDueTrophies(ports: Parameters<typeof awardSeasonTrophies>[0]) {
  return {
    async execute(): Promise<{ season: number; awarded: number; fresh: number }[]> {
      const award = awardSeasonTrophies(ports);
      const done = [];
      const cutover = await ports.seasons.cutover();
      for (const season of seasonsToDraw(ports.today(), cutover)) {
        const { trophies, fresh } = await award.execute({ season });
        done.push({ season, awarded: trophies.length, fresh: fresh.length });
      }
      return done;
    },
  };
}

/** The showcase of a player (#822): one shelf per season, the latest first. */
export function getTrophyShowcase(ports: { trophies: TrophyRepository }) {
  return {
    async execute(input: { userId: string }): Promise<TrophyShelf[]> {
      return trophyShelves(await ports.trophies.ofPlayer(input.userId));
    },
  };
}

/** The trophies to celebrate on the profile (#1135), in the order of the shelf. */
export function getNewTrophies(ports: { trophies: TrophyRepository }) {
  return {
    async execute(input: { userId: string }): Promise<Trophy[]> {
      return trophyShelves(await ports.trophies.unseen(input.userId)).flatMap(
        (shelf) => shelf.trophies,
      );
    },
  };
}

/** The celebration is closed: the player's trophies are not celebrated again (#1135). */
export function markTrophiesSeen(ports: { trophies: TrophyRepository }) {
  return {
    async execute(): Promise<void> {
      await ports.trophies.markSeen();
    },
  };
}

/** Sets the FrenchTrack account of the Témoin d'or by its pseudo; empty: none (#807). */
export function setTrophyWitness(ports: { trophies: TrophyRepository }) {
  return {
    async execute(input: { pseudo: string }): Promise<"saved" | "cleared"> {
      const pseudo = input.pseudo.trim();
      if ([...pseudo].length > PSEUDO_MAX_LENGTH) throw new UseCaseError("TROPHY_WITNESS_UNKNOWN");
      const outcome = await ports.trophies.setWitness(pseudo);
      if (outcome === "unknown") throw new UseCaseError("TROPHY_WITNESS_UNKNOWN");
      return outcome;
    },
  };
}
