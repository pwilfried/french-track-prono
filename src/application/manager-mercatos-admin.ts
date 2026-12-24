import { isRoundStuck } from "@/domain/manager-round-stuck";

import { UseCaseError } from "./errors";
import type {
  AdminManagerLeague,
  ManagerLeagueModerationRepository,
} from "./manager-league-moderation";

/**
 * What the admin learns about a participant during a round (#1314, #1606): never an amount nor a
 * number of bids, only whether they bid, not yet, or finished their mercato.
 */
export type MercatoParticipantStatus = "bid" | "not_yet" | "done";

export type AdminMercato = {
  id: string;
  name: string;
  memberCount: number;
  round: number;
  /** ISO 8601. */
  roundEndsAt: string;
  /** Over by more than 5 minutes, not closed. */
  stuck: boolean;
  /** How many participants hold a bid. */
  bidders: number;
};

export type AdminMercatos = {
  /** The stuck rounds first, then the mercatos under way. */
  stuck: AdminMercato[];
  running: AdminMercato[];
  /** Leagues in season, the newest first. */
  season: Pick<AdminManagerLeague, "id" | "name" | "memberCount">[];
};

export type RerunOutcome =
  | { ok: true; closed: number }
  | { ok: false; reason: "not_admin" | "unknown" }
  | { ok: false; reason: "failed"; code: string };

/**
 * Port: the mercatos for the admin (#1314). Real adapter = Supabase (the database checks the admin
 * and logs the rerun), fake = in memory. The statuses never carry an amount.
 */
export interface ManagerMercatoAdminRepository {
  statuses(leagueId: string): Promise<MercatoParticipantStatus[] | "not_admin">;
  /** Same function as the scheduled job, for this league only; a second run closes nothing. */
  rerun(leagueId: string): Promise<RerunOutcome>;
}

type Ports = {
  leagues: ManagerLeagueModerationRepository;
  mercatos: ManagerMercatoAdminRepository;
};

export function listAdminMercatos(ports: Ports) {
  return {
    async execute(input: { now: Date }): Promise<AdminMercatos> {
      const all = await ports.leagues.list();
      if (all === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const mercatos: AdminMercato[] = [];
      for (const league of all) {
        if (league.state.kind !== "mercato") continue;
        const statuses = await ports.mercatos.statuses(league.id);
        if (statuses === "not_admin") throw new UseCaseError("NOT_ADMIN");
        mercatos.push({
          id: league.id,
          name: league.name,
          memberCount: league.memberCount,
          round: league.state.round,
          roundEndsAt: league.state.roundEndsAt,
          stuck: isRoundStuck(league.state.roundEndsAt, input.now),
          bidders: statuses.filter((s) => s === "bid").length,
        });
      }
      return {
        stuck: mercatos.filter((m) => m.stuck),
        running: mercatos.filter((m) => !m.stuck),
        season: all
          .filter((l) => l.state.kind === "season")
          .map(({ id, name, memberCount }) => ({ id, name, memberCount })),
      };
    },
  };
}

export function rerunManagerRound(ports: Pick<Ports, "mercatos">) {
  return {
    /** Returns the number of rounds closed; a failure carries the database code to pass on. */
    async execute(input: { leagueId: string }): Promise<number> {
      const outcome = await ports.mercatos.rerun(input.leagueId);
      if (outcome.ok) return outcome.closed;
      if (outcome.reason === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome.reason === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
      if (outcome.reason !== "failed") throw new UseCaseError("MERCATO_RERUN_FAILED");
      throw new UseCaseError("MERCATO_RERUN_FAILED", { cause: outcome.code });
    },
  };
}
