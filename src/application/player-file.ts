import {
  managerStandings,
  seasonDuels,
  seasonPlayers,
  type SeasonFixture,
  type SeasonMatchday,
  type SeasonScore,
} from "@/domain/manager-championship";
import type { PseudoReportReason } from "@/domain/pseudo-report";
import { DEFAULT_REMINDER_SETTINGS, type ReminderSettings } from "@/domain/reminders";
import type { Metal, TrophyKind } from "@/domain/trophies";

import { UseCaseError } from "./errors";
import {
  getAdminPlayer,
  type AdminPlayer,
  type PlayerLeague,
  type PlayerModerationRepository,
} from "./player-moderation";

/** One of the latest predictions: the event and its points, never the podium. */
export type FilePrediction = {
  eventId: string;
  discipline: string;
  gender: "F" | "M" | "X";
  competition: string;
  /** Null until computed. */
  points: number | null;
};

export type FileTrophy = {
  id: string;
  season: number;
  kind: TrophyKind;
  metal: Metal | null;
  /** The league or championship; null for the general ranking and the Témoin d'or. */
  leagueName: string | null;
};

/** What is reported and still waits: a league they created, a reaction in its feed, their pseudo. */
export type PlayerReport = (
  | { kind: "league"; code: null; league: string }
  /** `code`: the reaction or the preset message. */
  | { kind: "emoji" | "message"; code: string; league: string }
  /** `code`: the reason given most often (#2388). */
  | { kind: "pseudo"; code: PseudoReportReason; league: null }
) & {
  id: string;
  /** How many players reported it: never which ones. */
  players: number;
  /** ISO 8601. */
  lastAt: string;
};

export type PlayerSanction = {
  id: string;
  kind: "warning" | "suspension";
  reason: string;
  /** ISO 8601. */
  startsAt: string;
  /** ISO 8601; null: a suspension for good, or a warning. */
  endsAt: string | null;
  /** Lifted by the admin before its end. */
  lifted: boolean;
  /** By the clock of the database. */
  running: boolean;
};

type Support = {
  /** ISO 8601; null when they never signed in. */
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  /** An invented account, not a real player. */
  demo: boolean;
  /** Notifications are on, on one device at least. */
  notified: boolean;
};

/** What the database adds to the line of the list. */
export type PlayerFileData = {
  /** The ids of the leagues they run. */
  ownedLeagues: string[];
  /** The latest five, the last one first. */
  predictions: FilePrediction[];
  managerTeams: {
    id: string;
    name: string;
    isOwner: boolean;
    athletes: number;
    /** The ids of the players of the league, this one included. */
    members: string[];
    matchdays: SeasonMatchday[];
    fixtures: SeasonFixture[];
    /** The complete scores only (#665). */
    scores: SeasonScore[];
  }[];
  trophies: FileTrophy[];
  reports: PlayerReport[];
  /** The latest first. */
  sanctions: PlayerSanction[];
  support: Support & {
    /** Null: never changed. */
    reminders: ReminderSettings["families"] | null;
  };
};

/** The file of a player in the back-office (#1324). Never their e-mail address. */
export type PlayerFile = {
  player: AdminPlayer;
  leagues: (PlayerLeague & { isOwner: boolean })[];
  managerTeams: {
    id: string;
    name: string;
    isOwner: boolean;
    athletes: number;
    players: number;
    /** Null before the first scored matchday. */
    rank: number | null;
  }[];
  predictions: FilePrediction[];
  trophies: FileTrophy[];
  reports: PlayerReport[];
  sanctions: PlayerSanction[];
  /** The suspension that runs now. */
  suspension: PlayerSanction | null;
  support: Support & { reminders: ReminderSettings["families"] };
};

/** Who the league ranks: its players and the places of those who left (#2954). */
const playersOf = (team: PlayerFileData["managerTeams"][number]) =>
  seasonPlayers(team.members, team.fixtures);

/** The rank of the player, as the league page gives it; null while everyone is level at zero. */
function managerRank(playerId: string, team: PlayerFileData["managerTeams"][number]) {
  if (team.scores.length === 0) return null;
  const duels = seasonDuels(team.matchdays, team.fixtures, team.scores);
  return managerStandings(playersOf(team), duels).find((r) => r.userId === playerId)?.rank ?? null;
}

/** Everything the admin needs to help or moderate a player; null when there is no such player. */
export function getPlayerFile(ports: { players: PlayerModerationRepository }) {
  return {
    async execute(input: { playerId: string }): Promise<PlayerFile | null> {
      const { playerId } = input;
      const [player, leagues, file] = await Promise.all([
        getAdminPlayer(ports).execute(input),
        ports.players.leaguesOf(playerId),
        ports.players.file(playerId),
      ]);
      if (leagues === "not_admin" || file === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (!player || !file) return null;
      return {
        player,
        leagues: leagues.map((l) => ({ ...l, isOwner: file.ownedLeagues.includes(l.id) })),
        managerTeams: file.managerTeams.map((team) => ({
          id: team.id,
          name: team.name,
          isOwner: team.isOwner,
          athletes: team.athletes,
          players: playersOf(team).length,
          rank: managerRank(playerId, team),
        })),
        predictions: file.predictions,
        trophies: file.trophies,
        reports: file.reports,
        sanctions: file.sanctions,
        suspension: file.sanctions.find((s) => s.running) ?? null,
        support: {
          ...file.support,
          reminders: file.support.reminders ?? DEFAULT_REMINDER_SETTINGS.families,
        },
      };
    },
  };
}
