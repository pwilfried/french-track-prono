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

/**
 * The day index (0 = first day) of each event: `cuts[k]` is the event day k + 1 starts with. An
 * event is on the last day that has started by then, whatever the days before hold (#3056).
 */
export function dayIndexes(count: number, cuts: number[]): number[] {
  return Array.from({ length: count }, (_, i) => cuts.findLastIndex((cut) => cut <= i) + 1);
}

/** The cuts that put each event on its day (never back in time); an empty day starts past the last one. */
export function cutsOfDays(indexes: number[], dayCount: number): number[] {
  return Array.from({ length: Math.max(0, dayCount - 1) }, (_, k) => {
    const first = indexes.indexOf(k + 1);
    return first === -1 ? indexes.length : first;
  });
}

/** Where the days a preview starts from come from. */
export type DaySource = "printed" | "times" | "none";

/**
 * The cuts a preview starts from: the days printed above the events when they are all days of the
 * competition, in order; else where times start over, if they do.
 */
export function startingCuts(
  finals: readonly { time: string | null; day?: string }[],
  days: string[],
): { cuts: number[]; source: DaySource } {
  const printed = finals.map(({ day }) => (day ? days.indexOf(day) : -1));
  if (printed.every((day, i) => day >= (printed[i - 1] ?? 0))) {
    return { cuts: cutsOfDays(printed, days.length), source: "printed" };
  }
  const suggested = suggestDayCuts(finals.map((f) => f.time));
  const indexes = dayIndexes(finals.length, suggested).map((day) => Math.min(day, days.length - 1));
  return {
    cuts: cutsOfDays(indexes, days.length),
    source: suggested.length > 0 ? "times" : "none",
  };
}

/** Events in a row on the same day, from the first to the last one. */
export type DayRun = { day: number; first: number; last: number };

export function dayRuns(indexes: number[]): DayRun[] {
  const runs: DayRun[] = [];
  indexes.forEach((day, i) => {
    const run = runs.at(-1);
    if (run?.day === day) run.last = i;
    else runs.push({ day, first: i, last: i });
  });
  return runs;
}

/**
 * Puts a whole run on another day. The other runs keep their day unless it is in the way: they
 * then take the nearest one that leaves each run its own day.
 */
export function moveRun(indexes: number[], run: number, day: number): number[] {
  return dayRuns(indexes).flatMap(({ day: own, first, last }, r) => {
    const to =
      r < run ? Math.min(own, day - (run - r)) : r > run ? Math.max(own, day + (r - run)) : day;
    return Array.from({ length: last - first + 1 }, () => to);
  });
}

/**
 * The stadium time zones the admin picks from (one city each, the labels live in the messages
 * file). The PDF gives the stadium's time; the app keeps the instant and shows Paris time.
 */
export const STADIUM_ZONES = [
  "Europe/Paris",
  "Europe/London",
  "Europe/Lisbon",
  "Europe/Athens",
  "Africa/Casablanca",
  "Africa/Nairobi",
  "Asia/Qatar",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "America/New_York",
  "America/Jamaica",
  "America/Los_Angeles",
] as const;
export type StadiumZone = (typeof STADIUM_ZONES)[number];

/** No competition of the game lasts longer: bounds the days offered. */
const MAX_COMPETITION_DAYS = 14;

/** Every day of a competition, "YYYY-MM-DD", from its first to its last (14 at most). */
export function competitionDays(startsOn: string, endsOn: string): string[] {
  const first = new Date(`${startsOn}T00:00:00Z`);
  const last = new Date(`${endsOn}T00:00:00Z`);
  const days: string[] = [];
  for (
    let d = first;
    days.length === 0 || (d <= last && days.length < MAX_COMPETITION_DAYS);
    d = new Date(d.getTime() + 86400000)
  ) {
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

/** When an event of the program starts and locks; null instants when the PDF gives no time. */
export type ScheduledEvent = { day: string; startsAt: string | null; locksAt: string | null };

/**
 * The day, start and lock of each event: `cuts` (indexes) say where each next day starts; more
 * cuts than days keep the events on the last day. Times are the stadium's, in `timeZone`.
 */
export function scheduleProgram(
  times: (string | null)[],
  days: string[],
  cuts: number[],
  timeZone: string,
): ScheduledEvent[] {
  const indexes = dayIndexes(times.length, cuts);
  return times.map((time, i) => {
    const day = days[Math.min(indexes[i]!, days.length - 1)]!;
    const startsAt = time ? stadiumInstant(day, time, timeZone) : null;
    return { day, startsAt, locksAt: startsAt ? lockInstant(startsAt) : null };
  });
}

/** The city of a time zone, as the zone names it: "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export function zoneCity(zone: string): string {
  return (zone.split("/").at(-1) ?? zone).replace(/_/g, " ");
}

const folded = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/**
 * The time zones whose city (its French label when there is one, else the zone's own) or name
 * holds the search, accents and case aside; all of them for an empty search.
 */
export function searchZones(
  zones: readonly string[],
  query: string,
  labels: Record<string, string> = {},
): string[] {
  const wanted = folded(query);
  if (!wanted) return [...zones];
  return zones.filter((zone) =>
    [labels[zone] ?? "", zoneCity(zone), zone].some((name) => folded(name).includes(wanted)),
  );
}

/** The zone of a city, when exactly one zone (or its French label) is named like it; else "". */
export function zoneOfCity(
  zones: readonly string[],
  city: string | null,
  labels: Record<string, string> = {},
): string {
  const wanted = folded(city ?? "");
  if (!wanted) return "";
  const found = zones.filter((zone) =>
    [labels[zone] ?? "", zoneCity(zone)].some((name) => folded(name) === wanted),
  );
  return found.length === 1 ? found[0]! : "";
}
