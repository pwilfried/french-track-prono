/**
 * The free push notification of the admin (#1330): what they type, what it may contain, and the
 * 10 seconds during which a send can still be cancelled.
 */

export const PUSH_TITLE_MAX = 40;
export const PUSH_MESSAGE_MAX = 120;
/** A free send leaves this long after the request; until then it can be cancelled. */
export const PUSH_DELAY_SECONDS = 10;
/** Free sends an admin may make a day (Paris day); the automatic reminders do not count. */
export const PUSH_DAILY_LIMIT = 1;

/** The pages a notification may open: a page of the app, nothing else. */
export const PUSH_DESTINATIONS = ["/communaute", "/", "/competitions", "/ligues"] as const;
export type PushDestination = (typeof PUSH_DESTINATIONS)[number];

export type PushTarget =
  { kind: "all" } | { kind: "league"; id: string } | { kind: "competition"; id: string };

export type PushInput = {
  title: string;
  message: string;
  link: PushDestination;
  target: PushTarget;
};

/** Pictographs and symbols: no emoji in a notification (#1851). */
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

export const hasEmoji = (text: string) => EMOJI.test(text);

export const isPushDestination = (value: string): value is PushDestination =>
  (PUSH_DESTINATIONS as readonly string[]).includes(value);

/** The input trimmed, or null when it breaks a rule (empty, too long, an emoji, a target without id). */
export function checkPush(input: {
  title: string;
  message: string;
  link: string;
  target: PushTarget;
}): PushInput | null {
  const title = input.title.trim();
  const message = input.message.trim();
  const long = (text: string, max: number) => [...text].length > max;
  if (!title || !message || long(title, PUSH_TITLE_MAX) || long(message, PUSH_MESSAGE_MAX))
    return null;
  if (hasEmoji(title) || hasEmoji(message) || !isPushDestination(input.link)) return null;
  if (input.target.kind !== "all" && !input.target.id) return null;
  return { title, message, link: input.link, target: input.target };
}

/** The token a device received with a notification, 32 random bytes in hexadecimal (#2106). */
export const isPushOpenToken = (text: string) => /^[0-9a-f]{64}$/.test(text);

/** The players touched by a target. */
export type PushAudience = { reached: number; muted: number };

export type PushHistoryEntry = {
  id: string;
  title: string;
  message: string;
  target: PushTarget["kind"];
  /** A test to the admin's own devices. */
  test: boolean;
  /** ISO 8601. */
  sendAt: string;
  cancelled: boolean;
  received: number;
  failed: number;
  /** Devices that opened it: a total, never which ones (#2106). */
  opened: number;
};

export type PushState = {
  remaining: number;
  /** The latest announcement, to reuse as a notification; null when there is none. */
  lastAnnouncement: { title: string; message: string; link: string } | null;
};

/** A league or a competition a send can target. */
export type PushTargetChoice = { id: string; name: string };
export type PushTargetChoices = { leagues: PushTargetChoice[]; competitions: PushTargetChoice[] };
