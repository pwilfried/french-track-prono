/** Default lock: 5 minutes before the start, as for an event added by hand. */
export const DEFAULT_LOCK_MINUTES = 5;

/** The offset (minutes) of a time zone at an instant. */
function zoneOffset(instant: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** Whether the name is a time zone the runtime knows (the stadium's city, confirmed by the admin). */
export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The instant (ISO, UTC) of a wall-clock time "YYYY-MM-DD" + "HH:mm" in the stadium's time zone;
 * null when the date, time or zone is not valid.
 */
export function stadiumInstant(day: string, time: string, timeZone: string): string | null {
  const d = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const t = time.match(/^(\d{2}):(\d{2})$/);
  if (!d || !t || !isTimeZone(timeZone)) return null;
  const [y, mo, da, h, mi] = [d[1], d[2], d[3], t[1], t[2]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const wall = new Date(Date.UTC(y, mo - 1, da, h, mi));
  if (wall.getUTCFullYear() !== y || wall.getUTCMonth() !== mo - 1 || wall.getUTCDate() !== da) {
    return null;
  }
  if (h > 23 || mi > 59) return null;
  // Two passes settle the offset around a change of hour.
  let instant = new Date(wall.getTime() - zoneOffset(wall, timeZone) * 60000);
  instant = new Date(wall.getTime() - zoneOffset(instant, timeZone) * 60000);
  return instant.toISOString();
}

/** The lock instant of an event: `minutes` before its start. */
export function lockInstant(startIso: string, minutes = DEFAULT_LOCK_MINUTES): string {
  return new Date(new Date(startIso).getTime() - minutes * 60000).toISOString();
}

/**
 * Where a multi-day program probably changes day: the indexes whose time is earlier than the
 * previous one (times start over). Events without a time are skipped. The admin can move the cut.
 */
export function suggestDayCuts(times: (string | null)[]): number[] {
  const cuts: number[] = [];
  let last: string | null = null;
  times.forEach((time, i) => {
    if (!time) return;
    if (last !== null && time < last) cuts.push(i);
    last = time;
  });
  return cuts;
}

/** The day index (0 = first day) of each event, given the cut indexes. */
export function dayIndexes(count: number, cuts: number[]): number[] {
  const sorted = [...cuts].sort((a, b) => a - b);
  return Array.from({ length: count }, (_, i) => sorted.filter((c) => c <= i).length);
}
