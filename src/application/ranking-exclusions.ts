import { exclusionPodium, type ExclusionPreview, type TrophyLine } from "@/domain/trophies";

import { UseCaseError } from "./errors";
import { linesOf, type RankingRepository } from "./rankings";
import { seasonLeagueLines, type TrophyLeague, type TrophyRepository } from "./trophies";

/** The reasons of an exclusion (#1316), picked in one tap; never shown to the players. */
export const EXCLUSION_REASONS = ["multi_account", "copied_predictions", "other"] as const;
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number];

/** At most this many accounts excluded, or kept, at once (the bound of the database). */
export const EXCLUSION_MAX_PLAYERS = 10;

/**
 * « Podium à vérifier » (#1316): a group of members of a league who posted the same podiums at the
 * same minute on several events of the season, computed in the database from the predictions
 * only (never an address nor a device).
 */
export type PodiumFlag = {
  leagueId: string;
  leagueName: string;
  season: number;
  /** In the order of their pseudos. */
  players: { userId: string; pseudo: string }[];
  /** The events where all of them posted the same podium at the same minute. */
  sameEvents: number;
  /** The events where each of them posted one. */
  events: number;
  /** Their accounts were all created the same day. */
  sameDay: boolean;
};

/**
 * Port: the exclusions from a season ranking (#1316). Real adapter = Supabase (admin only, every
 * change a line of the Historique, undone there), fake = in memory.
 */
export interface RankingExclusionRepository {
  /** Admin only: the suspect groups of the season, those kept (« Rien à reprocher ») left out. */
  podiumFlags(season: number): Promise<PodiumFlag[]>;
  /** Admin only: « Rien à reprocher »; the group is no longer flagged. Returns the log line. */
  dismissFlag(input: { leagueId: string; season: number; userIds: string[] }): Promise<string>;
  /**
   * Admin only: the players leave the ranking of the league (null: the general one) for the
   * season; their predictions stay. Returns the log line, undone from the Historique.
   */
  exclude(input: {
    userIds: string[];
    leagueId: string | null;
    season: number;
    reason: ExclusionReason;
  }): Promise<string>;
}

const seasonOk = (season: number) => Number.isInteger(season) && season >= 2000 && season <= 2100;

/** The flags of a season, for the card « Podium à vérifier » (#1316). */
export function getPodiumFlags(ports: { exclusions: RankingExclusionRepository }) {
  return {
    async execute(input: { season: number }): Promise<PodiumFlag[]> {
      if (!seasonOk(input.season)) throw new UseCaseError("RANKING_EXCLUSION_INVALID");
      return ports.exclusions.podiumFlags(input.season);
    },
  };
}

/** « Rien à reprocher » (#1316): the podium is kept as it is; returns the line to undo. */
export function dismissPodiumFlag(ports: { exclusions: RankingExclusionRepository }) {
  return {
    async execute(input: { leagueId: string; season: number; userIds: string[] }) {
      const userIds = [...new Set(input.userIds)];
      if (
        !seasonOk(input.season) ||
        !input.leagueId ||
        userIds.length < 2 ||
        userIds.length > EXCLUSION_MAX_PLAYERS
      ) {
        throw new UseCaseError("RANKING_EXCLUSION_INVALID");
      }
      return ports.exclusions.dismissFlag({ ...input, userIds });
    },
  };
}

const isReason = (value: string): value is ExclusionReason =>
  (EXCLUSION_REASONS as readonly string[]).includes(value);

/** Excludes players from a season ranking (#1316); returns the line to undo. */
export function excludeFromRanking(ports: { exclusions: RankingExclusionRepository }) {
  return {
    async execute(input: {
      userIds: string[];
      leagueId: string | null;
      season: number;
      reason: string;
    }): Promise<string> {
      const userIds = [...new Set(input.userIds)];
      if (
        !seasonOk(input.season) ||
        !isReason(input.reason) ||
        userIds.length < 1 ||
        userIds.length > EXCLUSION_MAX_PLAYERS
      ) {
        throw new UseCaseError("RANKING_EXCLUSION_INVALID");
      }
      return ports.exclusions.exclude({ ...input, userIds, reason: input.reason });
    },
  };
}

/** A ranking the player can be excluded from; `leagueId` null: the general ranking. */
export type ExclusionChoice = {
  leagueId: string | null;
  name: string;
  /** The player's rank there now; null: not ranked. */
  rank: number | null;
  players: number;
};

/** Everything the screen « Exclure » shows before the admin confirms (#1316). */
export type ExclusionPlan = {
  pseudo: string;
  /** The group the app flagged with the player, if any (their league first). */
  flag: PodiumFlag | null;
  choices: ExclusionChoice[];
  chosen: ExclusionChoice;
  /** Who leaves the ranking: the player, then the linked accounts when asked. */
  excluded: { userId: string; pseudo: string }[];
  /** The linked accounts of the flag, excluded or not. */
  linked: { userId: string; pseudo: string }[];
  preview: ExclusionPreview;
  /** Pseudo of each player of the podiums. */
  pseudos: Record<string, string>;
};

/**
 * Prepares the exclusion of a player (#1316): the rankings of the season they are in (each of
 * their leagues, the general one), the flag that names them, and the podium before and after,
 * computed as the draw of the trophies would (src/application/trophies.ts), but on the lines of
 * the season so far. `linked`: the accounts of the flag leave the ranking too.
 */
export function prepareRankingExclusion(ports: {
  exclusions: RankingExclusionRepository;
  trophies: TrophyRepository;
  ranking: RankingRepository;
}) {
  return {
    async execute(input: {
      season: number;
      userId: string;
      /** Undefined: the league of the flag, else the first league, else the general ranking. */
      leagueId?: string | null;
      linked: boolean;
    }): Promise<ExclusionPlan> {
      if (!seasonOk(input.season)) throw new UseCaseError("RANKING_EXCLUSION_INVALID");
      const [facts, flags] = await Promise.all([
        ports.trophies.seasonFacts(input.season),
        ports.exclusions.podiumFlags(input.season),
      ]);
      const lines = await linesOf(
        ports.ranking,
        facts.competitions.map((c) => c.slug),
      );
      const already = facts.exclusions ?? [];
      const out = (userId: string, leagueId: string | null) =>
        already.some((x) => x.userId === userId && x.leagueId === leagueId);

      /** The lines and members of a ranking, those already excluded left out. */
      const rankingOf = (league: TrophyLeague | null): [TrophyLine[], string[] | null] => {
        if (!league) return [lines.filter((l) => !out(l.userId, null)), null];
        const ranked = league.members.filter((m) => !out(m.userId, league.id));
        return [seasonLeagueLines(league, lines, ranked), ranked.map((m) => m.userId)];
      };
      const leagues = facts.leagues.filter(
        (l) => l.members.some((m) => m.userId === input.userId) && !out(input.userId, l.id),
      );
      const options: (TrophyLeague | null)[] = [
        ...leagues,
        ...(out(input.userId, null) ? [] : [null]),
      ];
      const choices = options.map((league): ExclusionChoice => {
        const [ofRanking, members] = rankingOf(league);
        const preview = exclusionPodium(ofRanking, members, [input.userId]);
        return {
          leagueId: league?.id ?? null,
          name: league?.name ?? "",
          rank: preview.excludedRanks[0]!.rank,
          players: preview.players,
        };
      });
      if (choices.length === 0) throw new UseCaseError("RANKING_ALREADY_EXCLUDED");

      const mine = flags.filter((f) => f.players.some((p) => p.userId === input.userId));
      const wanted =
        input.leagueId !== undefined
          ? input.leagueId
          : (mine[0]?.leagueId ?? leagues[0]?.id ?? null);
      const chosen = choices.find((c) => c.leagueId === wanted) ?? choices[0]!;
      const flag = mine.find((f) => f.leagueId === chosen.leagueId) ?? mine[0] ?? null;

      const pseudos: Record<string, string> = {};
      for (const l of lines) pseudos[l.userId] = l.pseudo;
      for (const p of flags.flatMap((f) => f.players)) pseudos[p.userId] = p.pseudo;
      const pseudo = pseudos[input.userId];
      if (!pseudo) throw new UseCaseError("RANKING_EXCLUSION_INVALID");

      const linked = (flag?.players ?? []).filter(
        (p) =>
          p.userId !== input.userId &&
          !out(p.userId, chosen.leagueId) &&
          (chosen.leagueId === null ||
            leagues
              .find((l) => l.id === chosen.leagueId)!
              .members.some((m) => m.userId === p.userId)),
      );
      const excluded = [
        { userId: input.userId, pseudo },
        ...(input.linked ? linked.slice(0, EXCLUSION_MAX_PLAYERS - 1) : []),
      ];
      const [ofRanking, members] = rankingOf(leagues.find((l) => l.id === chosen.leagueId) ?? null);
      return {
        pseudo,
        flag,
        choices,
        chosen,
        excluded,
        linked,
        preview: exclusionPodium(
          ofRanking,
          members,
          excluded.map((p) => p.userId),
        ),
        pseudos,
      };
    },
  };
}
