import { TIME_ZONE } from "./competition";

/**
 * « 💡 Une idée pour l'app ? » (#1349): a player sends an idea, a bug or anything else to the team,
 * and follows its status. The text goes to the admins only, never to another player (non-goal 6).
 * Same limits as the database (supabase/migrations/20261206180000_suggestions.sql).
 */
export const SUGGESTION_KINDS = ["idea", "bug", "other"] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

/** In the order a suggestion moves through, « Pas pour l'instant » last. */
export const SUGGESTION_STATUSES = ["received", "studying", "planned", "done", "declined"] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

export const SUGGESTION_TEXT_MIN = 10;
export const SUGGESTION_TEXT_MAX = 1000;
export const SUGGESTION_PAGE_MAX = 200;
export const SUGGESTION_REPLY_MAX = 280;
/** Suggestions a player may send per Paris day (anti-spam). */
export const SUGGESTION_DAILY_LIMIT = 5;

export const isSuggestionKind = (value: string): value is SuggestionKind =>
  (SUGGESTION_KINDS as readonly string[]).includes(value);

export const isSuggestionStatus = (value: string): value is SuggestionStatus =>
  (SUGGESTION_STATUSES as readonly string[]).includes(value);

/** Characters as the database counts them: an emoji is one. */
const length = (text: string) => [...text].length;

export type NewSuggestion = { kind: SuggestionKind; text: string; page: string | null };

/** The suggestion as it will be kept: trimmed, an empty page is none; "invalid" otherwise. */
export function checkSuggestion(input: {
  kind: string;
  text: string;
  page: string;
}): NewSuggestion | "invalid" {
  const text = input.text.trim();
  const page = input.page.trim();
  if (
    !isSuggestionKind(input.kind) ||
    length(text) < SUGGESTION_TEXT_MIN ||
    length(text) > SUGGESTION_TEXT_MAX ||
    length(page) > SUGGESTION_PAGE_MAX
  ) {
    return "invalid";
  }
  return { kind: input.kind, text, page: page || null };
}

/** The team's reply, trimmed; null when empty, "invalid" when too long. */
export function checkReply(reply: string): string | null | "invalid" {
  const trimmed = reply.trim();
  if (!trimmed) return null;
  return length(trimmed) > SUGGESTION_REPLY_MAX ? "invalid" : trimmed;
}

const parisDay = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });

/** How many more suggestions the player may send today (Paris day), never under zero. */
export function remainingToday(sentAt: Date[], now: Date): number {
  const today = parisDay.format(now);
  const sent = sentAt.filter((at) => parisDay.format(at) === today).length;
  return Math.max(0, SUGGESTION_DAILY_LIMIT - sent);
}

/** How many suggestions have each status, every status present. */
export function suggestionCounts(
  suggestions: { status: SuggestionStatus }[],
): Record<SuggestionStatus, number> {
  const counts = Object.fromEntries(SUGGESTION_STATUSES.map((s) => [s, 0])) as Record<
    SuggestionStatus,
    number
  >;
  for (const { status } of suggestions) counts[status] += 1;
  return counts;
}
