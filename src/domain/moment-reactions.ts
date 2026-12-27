import type { Outfit } from "./outfit";
import { isReaction, REACTIONS, type Reaction } from "./reveal";

/**
 * How the members of a league react to its moments (#672), with no free text (non-goal 6): one of
 * the six reactions of the reveal (#1728), one of each per player, and one preset message per
 * player and moment. Codes only: src/app/messages.fr.ts writes the names and the sentences. The
 * database checks the same lists (supabase/migrations/20261216170000_stand_reactions.sql); a
 * reaction is stored with the kind « emoji », its name before #1728.
 */

export const PRESET_MESSAGES = [
  "well_played",
  "what_flair",
  "rematch",
  "bad_luck",
  "catching_up",
] as const;
export type PresetMessage = (typeof PRESET_MESSAGES)[number];

export const isPresetMessage = (value: string): value is PresetMessage =>
  (PRESET_MESSAGES as readonly string[]).includes(value);

/** One reaction or message of a league's feed, as a member reads it. */
export type MomentResponse = {
  id: string;
  /** The moment it answers, by its key in the league. */
  momentKey: string;
  kind: "emoji" | "message";
  code: string;
  /** Who sent it: their pseudo and outfit, nothing else (decision of 14 Nov 2026). */
  pseudo: string;
  outfit?: Outfit;
  mine: boolean;
  /** I reported it already. */
  reported: boolean;
};

export type ShownMessage = {
  id: string;
  code: PresetMessage;
  pseudo: string;
  outfit?: Outfit;
  mine: boolean;
  reported: boolean;
};

/** What one moment shows under it. */
export type MomentReactions = {
  counts: { code: Reaction; count: number; mine: boolean }[];
  messages: ShownMessage[];
  /** The preset message I sent, if any. */
  myMessage: PresetMessage | null;
};

/** A moment nobody reacted to yet. */
export const NO_REACTIONS: MomentReactions = {
  counts: REACTIONS.map((code) => ({ code, count: 0, mine: false })),
  messages: [],
  myMessage: null,
};

/**
 * What each moment shows, by moment key: every reaction with its count (fixed order), and the preset
 * messages in the order received. A code out of the lists is left out.
 */
export function momentReactions(responses: MomentResponse[]): Record<string, MomentReactions> {
  const shown: Record<string, MomentReactions> = {};
  for (const r of responses) {
    const moment = (shown[r.momentKey] ??= {
      counts: NO_REACTIONS.counts.map((c) => ({ ...c })),
      messages: [],
      myMessage: null,
    });
    if (r.kind === "emoji" && isReaction(r.code)) {
      const shownReaction = moment.counts.find((c) => c.code === r.code)!;
      shownReaction.count += 1;
      shownReaction.mine ||= r.mine;
    } else if (r.kind === "message" && isPresetMessage(r.code)) {
      moment.messages.push({
        id: r.id,
        code: r.code,
        pseudo: r.pseudo,
        ...(r.outfit ? { outfit: r.outfit } : {}),
        mine: r.mine,
        reported: r.reported,
      });
      if (r.mine) moment.myMessage = r.code;
    }
  }
  return shown;
}

/** The counts a moment shows the instant a player taps (#1857), before the server answers. */
export function withMomentReaction(
  counts: MomentReactions["counts"],
  code: string,
  on: boolean,
): MomentReactions["counts"] {
  return counts.map((c) =>
    c.code === code && c.mine !== on
      ? { ...c, mine: on, count: Math.max(0, c.count + (on ? 1 : -1)) }
      : c,
  );
}
