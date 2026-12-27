import {
  isPresetMessage,
  momentReactions,
  type MomentReactions,
  type MomentResponse,
  type PresetMessage,
} from "@/domain/moment-reactions";
import { isReaction, type Reaction } from "@/domain/reveal";

import { UseCaseError } from "./errors";

type Outcome = "done" | "refused";

/**
 * Port: the reactions to the moments of the leagues (#672). Real adapter = Supabase (the database
 * checks the member, the lists and the admin), fake = in memory.
 */
export interface MomentReactionRepository {
  /** Every reaction and message of a league's feed I may read; none outside the league. */
  list(leagueId: string): Promise<MomentResponse[]>;
  /** `refused` when I am not a member of the league, or the moment is unknown. */
  addReaction(leagueId: string, momentKey: string, reaction: Reaction): Promise<Outcome>;
  removeReaction(leagueId: string, momentKey: string, reaction: Reaction): Promise<Outcome>;
  /** Sends my preset message under the moment; it replaces the one I sent before. */
  sendMessage(leagueId: string, momentKey: string, message: PresetMessage): Promise<Outcome>;
  /** Reports a reaction or a message; twice changes nothing. */
  report(reactionId: string): Promise<"done" | "unknown" | "too_many">;
}

type Ports = { reactions: MomentReactionRepository };
type MomentInput = { leagueId: string; momentKey: string };

const refused = (outcome: Outcome) => {
  if (outcome === "refused") throw new UseCaseError("MOMENT_REACTION_REFUSED");
};

/** What each moment of a league shows under it, by moment key. */
export function getMomentReactions(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<Record<string, MomentReactions>> {
      return momentReactions(await ports.reactions.list(input.leagueId));
    },
  };
}

/** Adds (`on`) or removes one of the six reactions on a moment of my league. */
export function reactToMoment(ports: Ports) {
  return {
    async execute(input: MomentInput & { reaction: string; on: boolean }): Promise<void> {
      if (!isReaction(input.reaction)) throw new UseCaseError("INVALID_REACTION");
      const { leagueId, momentKey, reaction } = input;
      refused(
        await (input.on
          ? ports.reactions.addReaction(leagueId, momentKey, reaction)
          : ports.reactions.removeReaction(leagueId, momentKey, reaction)),
      );
    },
  };
}

/** Sends one of the preset messages under a moment of my league, replacing mine. */
export function sendPresetMessage(ports: Ports) {
  return {
    async execute(input: MomentInput & { message: string }): Promise<void> {
      if (!isPresetMessage(input.message)) throw new UseCaseError("INVALID_REACTION");
      refused(await ports.reactions.sendMessage(input.leagueId, input.momentKey, input.message));
    },
  };
}

/** Reports a reaction or a message to the admin; 20 reports a day at most (#913). */
export function reportMomentReaction(ports: Ports) {
  return {
    async execute(input: { reactionId: string }): Promise<void> {
      const outcome = await ports.reactions.report(input.reactionId);
      if (outcome === "unknown") throw new UseCaseError("REACTION_UNKNOWN");
      if (outcome === "too_many") throw new UseCaseError("REPORT_LIMIT");
    },
  };
}
