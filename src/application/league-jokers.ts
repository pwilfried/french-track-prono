import type { SpyLeader } from "@/domain/consensus";
import { inCatalogueOrder, isNewJoker, validateJokerChoice } from "@/domain/league-joker-choice";
import {
  PREDICTION_JOKERS,
  isPredictionJoker,
  jokerHand,
  type JokerGame,
  type JokerHand,
  type LeaguePlay,
  type PredictionJoker,
} from "@/domain/league-jokers";
import { isJokerCutReason, type JokerCut, type JokerCutReason } from "@/domain/joker-cut";
import { jokerToWatch, rarelyPlayed, type JokerStats } from "@/domain/joker-stats";

import { UseCaseError } from "./errors";

/**
 * A joker of the catalogue: whether a new league of its game may have it, and when the admin last
 * turned it on (null or absent: on since the start), for « Nouveau » (#2043).
 */
export type CatalogueJoker = { joker: string; active: boolean; activatedAt?: string | null };

/** A joker played in a league, by one of its members. */
export type LeagueJokerPlay = LeaguePlay;

/** Why playing or removing a joker did not happen, besides success. The database decides. */
export type JokerOutcome =
  | "done"
  | "locked"
  | "not_available"
  | "spy_spent"
  | "spy_too_early"
  | "not_in_league"
  | "not_member"
  | "bad_target"
  | "mirror_top"
  | "bad_mark"
  | "cocorico_off";

/**
 * Port: the league jokers (#1090). The catalogue of each game, the jokers each league received,
 * and the jokers played. Real adapter = Supabase (the player's session), fake = in memory.
 */
export interface LeagueJokerRepository {
  /** The jokers of a game, in their order, active or not. */
  catalogue(game: JokerGame): Promise<CatalogueJoker[]>;
  /** Turns a joker on or off for the leagues created from now on. */
  setActive(
    game: JokerGame,
    joker: string,
    active: boolean,
  ): Promise<"saved" | "not_admin" | "unknown">;
  /** The figures of each joker of a game over the current season (#1312). Admin only. */
  stats(game: JokerGame): Promise<JokerStats[] | "not_admin">;
  /** The stops of the jokers of a game, waiting or in force (#2378). Admin only. */
  cuts(game: JokerGame): Promise<JokerCut[] | "not_admin">;
  /**
   * Asks to stop a joker in every league, with what the players will read: applied after the
   * seconds left to cancel it. "already_off": turned off, or already being stopped.
   */
  cut(
    game: JokerGame,
    joker: string,
    order: JokerCutOrder,
  ): Promise<"planned" | "not_admin" | "unknown" | "already_off" | "invalid">;
  /** Cancels a stop still waiting. */
  cancelCut(id: string): Promise<"cancelled" | "not_admin" | "too_late">;
  /**
   * Applies a stop once its seconds are over ("waiting" before): the cards on events not locked go
   * back to the hand, the others keep their effect. Asked twice, it changes nothing more.
   */
  finishCut(id: string): Promise<"done" | "not_admin" | "waiting">;
  /** Puts a stopped joker back in the leagues that had it, and only there; never as a new one. */
  restore(game: JokerGame, joker: string): Promise<"saved" | "not_admin" | "unknown">;
  /** The jokers a league can play: the ones it received, without those turned off. */
  leagueJokers(leagueId: string): Promise<string[]>;
  /**
   * The jokers played in a league that the signed-in player may see: theirs, and the others' once
   * locked, a sabotage once the points of its event exist (#1247). A sabotage that missed is marked.
   */
  plays(leagueId: string): Promise<LeagueJokerPlay[]>;
  /**
   * Plays a joker on the signed-in player's prediction of the event; replaces the one on it.
   * `target`: the member a sabotage aims at; `mark`: the winner's mark a chrono puts down (#1248).
   */
  play(
    leagueId: string,
    eventId: string,
    joker: PredictionJoker,
    target?: string | null,
    mark?: number | null,
  ): Promise<JokerOutcome>;
  /** Takes back the joker of the event, before the lock (never the spy). */
  remove(leagueId: string, eventId: string): Promise<JokerOutcome>;
  /**
   * « Espion » (#1493): at each place, the athlete the league's members picked most on the event,
   * without any count, and nothing at a place with a tie (#1643); never a podium. Taken once, when
   * the spy was played, and read back unchanged (#1518). Only for the signed-in player who played
   * the spy there: JOKER_NOT_AVAILABLE otherwise, LEAGUE_NOT_FOUND outside the league.
   */
  spyTrend(leagueId: string, eventId: string): Promise<SpyLeader[]>;
  /**
   * The creator of a private league changes its 5 jokers before its first locked event (#2043): a
   * card taken out leaves the podiums it was put on, and the feed tells the members. "invalid":
   * not 5 distinct jokers turned on by the admin; "frozen": an event of the league is locked, or
   * a public league (its 4 jokers are fixed).
   */
  setLeagueJokers(
    leagueId: string,
    jokers: readonly PredictionJoker[],
  ): Promise<"saved" | "not_owner" | "frozen" | "invalid">;
  /** Whether the jokers of a league can still change (false outside the league). */
  jokersEditable(leagueId: string): Promise<boolean>;
  /**
   * The jokers the admin turned on since the league was created or its creator last saved its
   * cards, that the league does not have (#2043): offered to swap a card. Only for the creator of
   * a private league not started yet; empty for anyone else.
   */
  newJokers(leagueId: string): Promise<string[]>;
}

/** Why a joker is stopped, and the announcement to the players. */
export type JokerCutOrder = {
  reason: JokerCutReason;
  announcement: { title: string; subtitle: string };
};

const CODES = {
  locked: "JOKER_LOCKED",
  not_available: "JOKER_NOT_AVAILABLE",
  spy_spent: "JOKER_SPY_SPENT",
  spy_too_early: "JOKER_SPY_TOO_EARLY",
  not_in_league: "JOKER_NOT_IN_LEAGUE",
  not_member: "LEAGUE_NOT_FOUND",
  bad_target: "JOKER_BAD_TARGET",
  mirror_top: "JOKER_MIRROR_TOP",
  bad_mark: "JOKER_BAD_MARK",
  cocorico_off: "JOKER_COCORICO_OFF",
} as const;

const known = (jokers: string[]) => jokers.filter(isPredictionJoker);

/** The catalogue of a game, as the back-office and the screen that creates a league show it. */
export function listJokerCatalogue(ports: { jokers: Pick<LeagueJokerRepository, "catalogue"> }) {
  return {
    async execute(input: { game: JokerGame }): Promise<CatalogueJoker[]> {
      return ports.jokers.catalogue(input.game);
    },
  };
}

/**
 * A joker of the back-office (#1312): its state, its figures, whether it is rarely played, and its
 * stop, waiting or in force (#2378).
 */
export type JokerBoardCard = CatalogueJoker & {
  stats: JokerStats;
  rare: boolean;
  cut: JokerCut | null;
};

/**
 * Back-office › Jokers (#1312): the jokers of a game to turn on and the ones to choose from, with
 * their figures of the season, apart from the ones stopped everywhere (#2378). `watch`: the joker whose figures to wait for before the next one.
 */
export function getJokerBoard(ports: {
  jokers: Pick<LeagueJokerRepository, "catalogue" | "stats" | "cuts">;
}) {
  return {
    async execute(input: { game: JokerGame }): Promise<{
      off: JokerBoardCard[];
      on: JokerBoardCard[];
      stopped: JokerBoardCard[];
      watch: string | null;
    }> {
      const [catalogue, stats, cuts] = await Promise.all([
        ports.jokers.catalogue(input.game),
        ports.jokers.stats(input.game),
        ports.jokers.cuts(input.game),
      ]);
      if (stats === "not_admin" || cuts === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const on = stats.filter((s) => catalogue.some((c) => c.active && c.joker === s.joker));
      const known = catalogue.flatMap((c) => {
        const own = stats.find((s) => s.joker === c.joker);
        return own ? [{ ...c, stats: own }] : [];
      });
      const watch = jokerToWatch(known);
      // A joker that has just arrived is not rare yet.
      const cards = known.map((c): JokerBoardCard => ({
        ...c,
        rare: c.active && c.joker !== watch && rarelyPlayed(c.stats, on),
        cut: cuts.find((cut) => cut.joker === c.joker) ?? null,
      }));
      return {
        off: cards.filter((c) => !c.active && !c.cut?.done),
        stopped: cards.filter((c) => !c.active && c.cut?.done),
        on: cards.filter((c) => c.active),
        watch,
      };
    },
  };
}

/**
 * The cards to choose from for a league (#2043): the active jokers of the game, and among them the
 * ones the admin turned on recently, marked « Nouveau ».
 */
export function listJokerChoices(ports: { jokers: Pick<LeagueJokerRepository, "catalogue"> }) {
  return {
    async execute(input: {
      game: JokerGame;
      now: Date;
    }): Promise<{ available: string[]; fresh: string[] }> {
      const active = (await ports.jokers.catalogue(input.game)).filter((j) => j.active);
      return {
        available: active.map((j) => j.joker),
        fresh: active
          .filter((j) => isNewJoker(j.activatedAt ?? null, input.now))
          .map((j) => j.joker),
      };
    },
  };
}

/** The admin turns a joker on or off; the leagues already created keep theirs. */
export function setJokerActive(ports: { jokers: Pick<LeagueJokerRepository, "setActive"> }) {
  return {
    async execute(input: { game: JokerGame; joker: string; active: boolean }): Promise<void> {
      const outcome = await ports.jokers.setActive(input.game, input.joker, input.active);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("JOKERS_UNAVAILABLE");
    },
  };
}

const CUT_CODES = {
  not_admin: "NOT_ADMIN",
  unknown: "JOKERS_UNAVAILABLE",
  already_off: "JOKER_ALREADY_OFF",
  invalid: "JOKER_CUT_REASON_MISSING",
} as const;

/** « Couper partout » (#2378): the admin stops a joker in every league, for a reason. */
export function cutJoker(ports: { jokers: Pick<LeagueJokerRepository, "cut"> }) {
  return {
    async execute(input: {
      game: JokerGame;
      joker: string;
      reason: string;
      /** What the players read, by reason. */
      announce: (reason: JokerCutReason) => JokerCutOrder["announcement"];
    }): Promise<void> {
      if (!isJokerCutReason(input.reason)) throw new UseCaseError("JOKER_CUT_REASON_MISSING");
      const outcome = await ports.jokers.cut(input.game, input.joker, {
        reason: input.reason,
        announcement: input.announce(input.reason),
      });
      if (outcome !== "planned") throw new UseCaseError(CUT_CODES[outcome]);
    },
  };
}

/** « Annuler la coupure », while it waits. */
export function cancelJokerCut(ports: { jokers: Pick<LeagueJokerRepository, "cancelCut"> }) {
  return {
    async execute(input: { id: string }): Promise<void> {
      const outcome = await ports.jokers.cancelCut(input.id);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "too_late") throw new UseCaseError("JOKER_CUT_TOO_LATE");
    },
  };
}

/** The end of the seconds left to cancel: whether the stop is in force now. */
export function finishJokerCut(ports: { jokers: Pick<LeagueJokerRepository, "finishCut"> }) {
  return {
    async execute(input: { id: string }): Promise<{ done: boolean }> {
      const outcome = await ports.jokers.finishCut(input.id);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return { done: outcome === "done" };
    },
  };
}

/** « Le remettre dans toutes les ligues »: only the ones that had it. */
export function restoreJoker(ports: { jokers: Pick<LeagueJokerRepository, "restore"> }) {
  return {
    async execute(input: { game: JokerGame; joker: string }): Promise<void> {
      const outcome = await ports.jokers.restore(input.game, input.joker);
      if (outcome !== "saved") throw new UseCaseError(CUT_CODES[outcome]);
    },
  };
}

const CHANGE_CODES = {
  not_owner: "NOT_LEAGUE_OWNER",
  frozen: "LEAGUE_JOKERS_FROZEN",
  invalid: "LEAGUE_JOKERS_INVALID",
} as const;

/** The creator changes the 5 jokers of their private league, until its first lock (#2043). */
export function changeLeagueJokers(ports: {
  jokers: Pick<LeagueJokerRepository, "setLeagueJokers">;
}) {
  return {
    async execute(input: { leagueId: string; jokers: string[] }): Promise<void> {
      const choice = validateJokerChoice(input.jokers, PREDICTION_JOKERS);
      if (!choice.ok) throw new UseCaseError(choice.code);
      const outcome = await ports.jokers.setLeagueJokers(input.leagueId, choice.jokers);
      if (outcome !== "saved") throw new UseCaseError(CHANGE_CODES[outcome]);
    },
  };
}

/**
 * The jokers of a league, in the order of the catalogue, whether they can still change, and the
 * jokers the admin turned on since, offered to its creator while the league has not started.
 */
export function getLeagueJokerChoice(ports: {
  jokers: Pick<LeagueJokerRepository, "leagueJokers" | "jokersEditable" | "newJokers">;
}) {
  return {
    async execute(input: {
      leagueId: string;
    }): Promise<{ jokers: PredictionJoker[]; editable: boolean; offered: PredictionJoker[] }> {
      const [jokers, editable, offered] = await Promise.all([
        ports.jokers.leagueJokers(input.leagueId),
        ports.jokers.jokersEditable(input.leagueId),
        ports.jokers.newJokers(input.leagueId),
      ]);
      return {
        jokers: inCatalogueOrder(known(jokers)),
        editable,
        offered: inCatalogueOrder(known(offered)),
      };
    },
  };
}

/** My jokers in a league: the ones left and the ones played, with their event. */
export function getMyLeagueJokers(ports: {
  jokers: Pick<LeagueJokerRepository, "leagueJokers" | "plays">;
}) {
  return {
    async execute(input: { leagueId: string; userId: string }): Promise<JokerHand> {
      const [jokers, plays] = await Promise.all([
        ports.jokers.leagueJokers(input.leagueId),
        ports.jokers.plays(input.leagueId),
      ]);
      return jokerHand(
        known(jokers),
        plays.filter((p) => p.userId === input.userId),
      );
    },
  };
}

/** One league on the page of an event: my jokers there, seen from the event. */
export type EventLeagueJokers = { leagueId: string; hand: JokerHand };

/**
 * My jokers in each league given, seen from one event (#1090): the joker on it, the ones left,
 * whether it can still change. Leagues without any joker are left out.
 */
export function getEventLeagueJokers(ports: {
  jokers: Pick<LeagueJokerRepository, "leagueJokers" | "plays">;
}) {
  return {
    async execute(input: {
      userId: string;
      leagueIds: string[];
      event: { id: string; open: boolean };
    }): Promise<EventLeagueJokers[]> {
      const leagues = await Promise.all(
        input.leagueIds.map(async (leagueId) => {
          const [jokers, plays] = await Promise.all([
            ports.jokers.leagueJokers(leagueId),
            ports.jokers.plays(leagueId),
          ]);
          const mine = plays.filter((p) => p.userId === input.userId);
          return {
            leagueId,
            jokers: known(jokers),
            hand: jokerHand(known(jokers), mine, input.event),
          };
        }),
      );
      return leagues
        .filter((l) => l.jokers.length > 0)
        .map(({ leagueId, hand }) => ({ leagueId, hand }));
    },
  };
}

/**
 * Plays a joker on my prediction of the event in a league, or takes it back (`joker` null), until
 * the lock. Another joker on the event is replaced; the spy is never taken back. A sabotage needs
 * its `target`, another member of the league (#1247); a chrono its `mark`, the winner's (#1248).
 */
export function playLeagueJoker(ports: { jokers: Pick<LeagueJokerRepository, "play" | "remove"> }) {
  return {
    async execute(input: {
      leagueId: string;
      eventId: string;
      joker: PredictionJoker | null;
      target?: string | null;
      mark?: number | null;
    }): Promise<void> {
      const outcome = input.joker
        ? await ports.jokers.play(
            input.leagueId,
            input.eventId,
            input.joker,
            input.target ?? null,
            input.mark ?? null,
          )
        : await ports.jokers.remove(input.leagueId, input.eventId);
      if (outcome !== "done") throw new UseCaseError(CODES[outcome]);
    },
  };
}

/**
 * « Espion »: before the lock, the trend of the predictions of the league's members on the event,
 * for a player who played the spy there: the most picked athlete at each place, no count, never a
 * podium (#1493, #1643). The database refuses it otherwise.
 */
export function getSpyTrend(ports: { jokers: Pick<LeagueJokerRepository, "spyTrend"> }) {
  return {
    async execute(input: { leagueId: string; eventId: string }): Promise<SpyLeader[]> {
      return ports.jokers.spyTrend(input.leagueId, input.eventId);
    },
  };
}
