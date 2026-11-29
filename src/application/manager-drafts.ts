import type { DisciplineFamily } from "@/domain/discipline";
import type { ManagerSex } from "@/domain/manager-rules";
import { MAX_BID_DIGITS, reservedCredits, type ManagerBid } from "@/domain/manager-bid";

import { UseCaseError, type ErrorCode } from "./errors";
import type { ManagerCatalogueRepository } from "./manager-catalogue";

/** Why a line of the draft was set aside at its validation (#1167). */
export type DraftRefusal = "not_in_catalogue" | "taken" | "below_price" | "over_budget";

/**
 * What refuses the draft as a whole: not a participant, round 1 over (`draft_closed`), or, during
 * round 1, no bid from them now; `mercato_closed` (not open yet) refuses its validation only.
 */
export type DraftClosed =
  | "not_member"
  | "draft_closed"
  | "mercato_closed"
  | "round_closing"
  | "round_done"
  | "mercato_done";
export type DraftOutcome = "placed" | DraftClosed | DraftRefusal;
export type DraftWithdrawOutcome = "withdrawn" | DraftClosed;

/**
 * Port: the secret draft of bids of the signed-in player (#1167), kept from joining the league to
 * the end of round 1. Real adapter = Supabase (the database checks the lines as bids, shows each
 * player their own draft only and deletes the drafts at the close of round 1); fake = in memory.
 */
export interface ManagerDraftRepository {
  /** The player's draft lines, the bid time being the time of the last change. */
  mine(leagueId: string): Promise<ManagerBid[] | "not_member">;
  /** Adds a line, or changes it: before the opening of the mercato and during round 1. */
  place(leagueId: string, athleteId: string, amount: number): Promise<DraftOutcome>;
  withdraw(leagueId: string, athleteId: string): Promise<DraftWithdrawOutcome>;
  /**
   * During round 1, places each line as a bid, in the order of the draft; returns the lines set
   * aside and why. The draft is then empty.
   */
  validate(leagueId: string): Promise<{ athleteId: string; refusal: DraftRefusal }[] | DraftClosed>;
}

const refused: Record<Exclude<DraftOutcome, "placed">, ErrorCode> = {
  not_member: "LEAGUE_NOT_FOUND",
  draft_closed: "MANAGER_DRAFT_CLOSED",
  mercato_closed: "MERCATO_NOT_OPEN",
  round_closing: "ROUND_CLOSING",
  round_done: "ROUND_DONE",
  mercato_done: "MERCATO_DONE",
  not_in_catalogue: "ATHLETE_NOT_IN_CATALOGUE",
  taken: "ATHLETE_TAKEN",
  below_price: "MANAGER_BID_BELOW_PRICE",
  over_budget: "MANAGER_BID_OVER_BUDGET",
};

/** A line of the draft, named from the catalogue, with what the team under construction reads. */
export type DraftLine = ManagerBid & {
  name: string;
  price: number;
  sex: ManagerSex | null;
  family: DisciplineFamily | null;
};
export type MyDraftView = { lines: DraftLine[]; reserved: number };

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "fr", { sensitivity: "base" });

/** The player's draft in a league, by athlete name, and the credits it reserves (#1167). */
export function getMyManagerDraft(ports: {
  drafts: ManagerDraftRepository;
  catalogue: ManagerCatalogueRepository;
}) {
  return {
    async execute(input: { leagueId: string }): Promise<MyDraftView> {
      const [lines, athletes] = await Promise.all([
        ports.drafts.mine(input.leagueId),
        ports.catalogue.list(input.leagueId),
      ]);
      if (lines === "not_member" || athletes === "not_member") {
        throw new UseCaseError("LEAGUE_NOT_FOUND");
      }
      const byId = new Map(athletes.map((a) => [a.athleteId, a]));
      return {
        lines: lines
          .map((l) => {
            const athlete = byId.get(l.athleteId);
            return {
              ...l,
              name: athlete?.name ?? "",
              price: athlete?.price ?? 0,
              sex: athlete?.sex ?? null,
              family: athlete?.family ?? null,
            };
          })
          .sort(byName),
        reserved: reservedCredits(lines),
      };
    },
  };
}

/** Adds or changes a line of the draft; the amount comes from the form, in whole credits. */
export function placeManagerDraft(ports: { drafts: ManagerDraftRepository }) {
  return {
    async execute(input: { leagueId: string; athleteId: string; amount: string }): Promise<void> {
      const text = input.amount.trim();
      if (!/^\d+$/.test(text) || text.length > MAX_BID_DIGITS || Number(text) <= 0) {
        throw new UseCaseError("MANAGER_BID_INVALID");
      }
      const outcome = await ports.drafts.place(input.leagueId, input.athleteId, Number(text));
      if (outcome !== "placed") throw new UseCaseError(refused[outcome]);
    },
  };
}

/** Withdraws a line of the draft. */
export function withdrawManagerDraft(ports: { drafts: ManagerDraftRepository }) {
  return {
    async execute(input: { leagueId: string; athleteId: string }): Promise<void> {
      const outcome = await ports.drafts.withdraw(input.leagueId, input.athleteId);
      if (outcome !== "withdrawn") throw new UseCaseError(refused[outcome]);
    },
  };
}

/** A line set aside at the validation: its athlete and why, as an error code. */
export type SetAsideLine = { athleteId: string; code: ErrorCode };

/**
 * « Valider mon brouillon » (#1167): during round 1 the lines become bids; those no longer valid
 * (athlete won or out of the catalogue, budget exceeded) are set aside and returned with why.
 */
export function validateManagerDraft(ports: { drafts: ManagerDraftRepository }) {
  return {
    async execute(input: { leagueId: string }): Promise<{ setAside: SetAsideLine[] }> {
      const outcome = await ports.drafts.validate(input.leagueId);
      if (typeof outcome === "string") throw new UseCaseError(refused[outcome]);
      return {
        setAside: outcome.map((l) => ({ athleteId: l.athleteId, code: refused[l.refusal] })),
      };
    },
  };
}
