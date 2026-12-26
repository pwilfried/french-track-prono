// The yellow and red cards of a player (#2380, #2387): a warning, or a suspension for 7 days, 30
// days or for good. The database keeps them and refuses; here, what the player is told.

export type Sanction = {
  id: string;
  kind: "warning" | "suspension";
  /** The words of the team, shown as text. */
  reason: string;
  startsAt: Date;
  /** Null: a suspension for good, or a warning. */
  endsAt: Date | null;
  /** The suspension runs now, by the clock of the database. */
  running: boolean;
  /** The player closed its message. */
  read: boolean;
  /** The provisional pseudo the team gave with this warning (#2388), while the player has it. */
  newPseudo: string | null;
};

/** What the player is told now: one thing at a time. */
export type SanctionNotice =
  | { kind: "suspended"; sanction: Sanction }
  /** The yellow card, until « J'ai compris ». */
  | { kind: "warned"; sanction: Sanction }
  /** « Te revoilà en piste », until closed. */
  | { kind: "back"; sanction: Sanction };

const latest = (sanctions: readonly Sanction[]) =>
  sanctions.reduce<Sanction | null>((a, b) => (a && a.startsAt >= b.startsAt ? a : b), null);

/**
 * The running suspension, else the latest sanction when its message is not closed yet. An older
 * message is never told after a newer one: a warning means nothing once the suspension came.
 */
export function sanctionNotice(sanctions: readonly Sanction[]): SanctionNotice | null {
  const running = sanctions.find((s) => s.running);
  if (running) return { kind: "suspended", sanction: running };
  const last = latest(sanctions);
  if (!last || last.read) return null;
  return { kind: last.kind === "warning" ? "warned" : "back", sanction: last };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** « Jour 3 sur 7 »: the day under way, of 24 hours each from the start. */
export type SuspensionProgress = {
  day: number;
  days: number;
  /** The days left, the one under way included; 1 on the last day. */
  daysLeft: number;
};

/** How far a suspension is; null for good. */
export function suspensionProgress(
  { startsAt, endsAt }: Pick<Sanction, "startsAt" | "endsAt">,
  now: Date,
): SuspensionProgress | null {
  if (!endsAt) return null;
  const days = Math.max(1, Math.round((endsAt.getTime() - startsAt.getTime()) / DAY_MS));
  const elapsed = Math.floor((now.getTime() - startsAt.getTime()) / DAY_MS);
  const day = Math.min(days, Math.max(1, elapsed + 1));
  return { day, days, daysLeft: days - day + 1 };
}
