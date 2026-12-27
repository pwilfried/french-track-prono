import type { Outfit } from "@/domain/outfit";

import { UseCaseError, type ErrorCode } from "./errors";

/** A player found by the start of their pseudo: never an identifier nor an e-mail. */
export type ReplacementCandidate = { pseudo: string; outfit: Outfit; member: boolean };

/** What anyone about to take a team may know of it: never its athletes nor its lineup. */
export type ReplacementNumbers = {
  rank: number;
  members: number;
  /** Championship points. */
  points: number;
  athletes: number;
  roundsLeft: number;
  roundsTotal: number;
};

/** A place of a league as the one who hands it over reads it, with the invitation pending. */
export type ReplacementPlace = {
  leagueName: string;
  leaving: { pseudo: string; outfit: Outfit };
  leavingIsOwner: boolean;
  mercatoOpen: boolean;
  numbers: ReplacementNumbers;
  pending: {
    id: string;
    invitee: { pseudo: string; outfit: Outfit };
    expiresAt: string;
    /** When the invitee may take the team (ISO 8601): null without notice (#2263). */
    takesOverAt: string | null;
  } | null;
};

/** An invitation received, which the invitee may still answer. */
export type ReplacementInvitation = {
  id: string;
  leagueId: string;
  leagueName: string;
  leaving: { pseudo: string; outfit: Outfit };
  leavingIsOwner: boolean;
  numbers: ReplacementNumbers;
  /** ISO 8601. */
  expiresAt: string;
  /**
   * The creator invited: the player replaced has until then to refuse, and the invitee takes the
   * team only after it (ISO 8601, #2263). Null when the player asked to go, or for the admin.
   */
  takesOverAt: string | null;
};

/** An invitation the creator sent for the signed-in player's place, which they may refuse. */
export type ReplacementNotice = {
  id: string;
  leagueId: string;
  leagueName: string;
  invitee: { pseudo: string; outfit: Outfit };
  /** The end of the notice (ISO 8601). */
  noticeUntil: string;
};

/** « a repris l'équipe de <pseudo> le <date> »: the pseudo is null once that account is gone. */
export type Takeover = { userId: string; fromPseudo: string | null; at: string };

type Refusal =
  | "not_allowed"
  | "active"
  | "refused"
  | "mercato_not_open"
  | "member"
  | "unknown_player"
  | "pending"
  | "season_over"
  | "expired";

/**
 * Replacing a participant of a Manager league once its mercato is open (#1984). Every right is
 * checked by the database (the player who goes, the creator for an inactive player after a notice,
 * the admin; only the invitee answers, #2263).
 */
export interface ManagerReplacementRepository {
  search(
    leagueId: string,
    leavingId: string,
    query: string,
  ): Promise<ReplacementCandidate[] | "not_allowed" | "too_many">;
  place(leagueId: string, leavingId: string): Promise<ReplacementPlace | "not_allowed">;
  invite(leagueId: string, leavingId: string, pseudo: string): Promise<"invited" | Refusal>;
  /**
   * Withdrawing an invitation already answered does nothing. The player replaced withdrawing the
   * creator's invitation refuses it.
   */
  cancel(invitationId: string): Promise<"cancelled" | "not_allowed">;
  received(): Promise<ReplacementInvitation[]>;
  /** The creator's invitations for the signed-in player's places, which they may refuse. */
  notices(): Promise<ReplacementNotice[]>;
  /** The participants whose place the signed-in player may hand over, themselves included. */
  replaceable(leagueId: string): Promise<string[]>;
  answer(
    invitationId: string,
    accept: boolean,
  ): Promise<
    { leagueId: string } | "not_allowed" | "expired" | "member" | "season_over" | "notice"
  >;
  takeovers(leagueId: string): Promise<Takeover[]>;
}

type Ports = { replacements: ManagerReplacementRepository };

/** The search starts at 3 characters; a pseudo has 24 at most. */
export const REPLACEMENT_QUERY_MIN = 3;
const QUERY_MAX = 24;

const REFUSALS: Record<Refusal | "too_many" | "notice", ErrorCode> = {
  not_allowed: "MANAGER_REPLACE_NOT_ALLOWED",
  active: "MANAGER_REPLACE_ACTIVE",
  refused: "MANAGER_REPLACE_REFUSED",
  notice: "MANAGER_REPLACE_NOTICE",
  too_many: "MANAGER_REPLACE_TOO_MANY_SEARCHES",
  mercato_not_open: "MANAGER_REPLACE_MERCATO_NOT_OPEN",
  member: "MANAGER_REPLACE_MEMBER",
  unknown_player: "MANAGER_REPLACE_UNKNOWN_PLAYER",
  pending: "MANAGER_REPLACE_PENDING",
  season_over: "MANAGER_REPLACE_SEASON_OVER",
  expired: "MANAGER_REPLACE_EXPIRED",
};

const refuse = (outcome: Refusal | "too_many" | "notice"): never => {
  throw new UseCaseError(REFUSALS[outcome]);
};

/** Looks a replacement up by the start of their pseudo; under 3 characters, nobody. */
export function searchReplacement(ports: Ports) {
  return {
    async execute(input: {
      leagueId: string;
      leavingId: string;
      query: string;
    }): Promise<ReplacementCandidate[]> {
      const query = input.query.trim();
      if (query.length < REPLACEMENT_QUERY_MIN) return [];
      const found = await ports.replacements.search(
        input.leagueId,
        input.leavingId,
        query.slice(0, QUERY_MAX),
      );
      return typeof found === "string" ? refuse(found) : found;
    },
  };
}

/** The place to hand over, for the player who goes, the creator or the admin. */
export function getReplacementPlace(ports: Ports) {
  return {
    async execute(input: { leagueId: string; leavingId: string }): Promise<ReplacementPlace> {
      const place = await ports.replacements.place(input.leagueId, input.leavingId);
      return place === "not_allowed" ? refuse(place) : place;
    },
  };
}

/** Invites the player of this pseudo to take the team; nothing changes until they accept. */
export function inviteReplacement(ports: Ports) {
  return {
    async execute(input: { leagueId: string; leavingId: string; pseudo: string }): Promise<void> {
      const pseudo = input.pseudo.trim();
      if (!pseudo) refuse("unknown_player");
      const outcome = await ports.replacements.invite(input.leagueId, input.leavingId, pseudo);
      if (outcome !== "invited") refuse(outcome);
    },
  };
}

/** Withdraws a pending invitation. */
export function cancelReplacement(ports: Ports) {
  return {
    async execute(input: { invitationId: string }): Promise<void> {
      const outcome = await ports.replacements.cancel(input.invitationId);
      if (outcome !== "cancelled") refuse(outcome);
    },
  };
}

/** The invitations the player received and may still answer, the soonest to expire first. */
export function listReplacementInvitations(ports: Ports) {
  return {
    async execute(): Promise<ReplacementInvitation[]> {
      return ports.replacements.received();
    },
  };
}

/** The creator's invitations for the player's places, the soonest notice to end first. */
export function listReplacementNotices(ports: Ports) {
  return {
    async execute(): Promise<ReplacementNotice[]> {
      return ports.replacements.notices();
    },
  };
}

/** Whose place the player may hand over in a league: the link on a name shows only for them. */
export function listReplaceable(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<Set<string>> {
      return new Set(await ports.replacements.replaceable(input.leagueId));
    },
  };
}

/** The invitee takes the team, or declines; returns the league. */
export function answerReplacement(ports: Ports) {
  return {
    async execute(input: { invitationId: string; accept: boolean }): Promise<string> {
      const outcome = await ports.replacements.answer(input.invitationId, input.accept);
      return typeof outcome === "string" ? refuse(outcome) : outcome.leagueId;
    },
  };
}

/** Who took over which team in a league, for the mention next to their name. */
export function listTakeovers(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<Takeover[]> {
      return ports.replacements.takeovers(input.leagueId);
    },
  };
}
