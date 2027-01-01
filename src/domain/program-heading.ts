import { plain } from "./competition-search";

/** The days a line of a start list prints, "YYYY-MM-DD": a single day when both are the same. */
export type PrintedDays = { from: string; to: string };

const MONTHS = [
  "jan(?:uary|vier|v)?",
  "feb(?:ruary)?|f[ée]v(?:rier|r)?",
  "mar(?:ch|s)?",
  "apr(?:il)?|avr(?:il)?",
  "may|mai",
  "june?|juin",
  "july?|juil(?:let)?",
  "aug(?:ust)?|ao[uû]t",
  "sept?(?:ember|embre)?",
  "oct(?:ober|obre)?",
  "nov(?:ember|embre)?",
  "d[ée]c(?:ember|embre)?",
];
const MONTH = `(${MONTHS.join("|")})\\b\\.?`;
const NUMBER = "(\\d{1,2})(?:st|nd|rd|th|er)?";
const YEAR = "(\\d{4})(?!\\d)";

const ISO = /(?<![\d-])(\d{4})-(\d{2})-(\d{2})(?![\d-])/;
const DAY_FIRST = new RegExp(`(?<!\\d)${NUMBER}\\s+${MONTH},?\\s+${YEAR}`, "i");
const MONTH_FIRST = new RegExp(`\\b${MONTH}\\s+${NUMBER},?\\s+${YEAR}`, "i");
const RANGE = new RegExp(
  `(?<!\\d)${NUMBER}(?:\\s+${MONTH}(?:\\s+${YEAR})?)?\\s*(?:-|–|to|au)\\s*${NUMBER}\\s+${MONTH}\\s+${YEAR}`,
  "i",
);

/** "Day 2 - 8 January 2027": the 2 is no day of the month. */
const DAY_NUMBER = /\b(?:day|jour|session|journée)\s+\d+/gi;
// A time or a mark next to the date: when it was printed, a record, never the day of the meeting.
const CLOCK_OR_MARK = /\d[.:h]\d/i;
const OTHER_DATE =
  /\b(?:print(?:ed)?|updated?|as of|created|generated|issued|imprimé|édité|record|lead|ranking)\b/i;
/** An athlete's line: a number, a name, a country; its date is a birth date. */
const ATHLETE_LINE = /^\d.*\s[A-Z]{3}(?:\s|$)/;

const monthNumber = (word: string) =>
  MONTHS.findIndex((month) => new RegExp(`^(?:${month})$`, "i").test(word)) + 1;

/** "YYYY-MM-DD", or null for a day that does not exist. */
function isoDay(year: string, month: number, day: string): string | null {
  const date = new Date(Date.UTC(Number(year), month - 1, Number(day)));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === Number(day)
    ? date.toISOString().slice(0, 10)
    : null;
}

/** The date a line holds, and the line without it. */
function findDate(raw: string): { days: PrintedDays; rest: string } | null {
  const line = raw.replace(DAY_NUMBER, "");
  const found = (match: RegExpMatchArray, from: string | null, to: string | null) =>
    from && to && from <= to ? { days: { from, to }, rest: line.replace(match[0], " ") } : null;

  const range = line.match(RANGE);
  if (range) {
    const [, first, firstMonth, firstYear, last, lastMonth, year] = range;
    const end = monthNumber(lastMonth!);
    return found(
      range,
      isoDay(firstYear ?? year!, firstMonth ? monthNumber(firstMonth) : end, first!),
      isoDay(year!, end, last!),
    );
  }
  const single = (match: RegExpMatchArray | null, year: number, month: number, day: number) => {
    if (!match) return null;
    const written = match[month]!;
    const number = /^\d+$/.test(written) ? Number(written) : monthNumber(written);
    const iso = isoDay(match[year]!, number, match[day]!);
    return found(match, iso, iso);
  };
  return (
    single(line.match(ISO), 1, 2, 3) ??
    single(line.match(DAY_FIRST), 3, 2, 1) ??
    single(line.match(MONTH_FIRST), 3, 1, 2)
  );
}

/**
 * The day (or the days) of the meeting a line prints, or null: a birth date, a record or the time
 * the document was printed is not one.
 */
export function printedDays(line: string): PrintedDays | null {
  const date = findDate(line);
  if (!date) return null;
  const rest = date.rest.trim();
  return CLOCK_OR_MARK.test(rest) || OTHER_DATE.test(rest) || ATHLETE_LINE.test(rest)
    ? null
    : date.days;
}

/** The city of a heading line, written before its country: "Stade Exemple - Ville (FRA)". */
export function printedCity(line: string): string | null {
  const bare = (findDate(line)?.rest ?? line).replace(/[\s,–|-]+$/, "").trim();
  const place = bare.match(/^(.+?)\s*\([A-Z]{3}\)$/);
  return (
    place?.[1]!
      .split(/\s+[-–|]\s+|,\s*/)
      .at(-1)!
      .trim() || null
  );
}

/** Cities of athletics whose French name is not the one printed, as `plain` writes them. */
const FRENCH_CITIES: Record<string, string> = {
  antwerp: "anvers",
  athens: "athenes",
  barcelona: "barcelone",
  beijing: "pekin",
  brussels: "bruxelles",
  copenhagen: "copenhague",
  geneva: "geneve",
  gothenburg: "goteborg",
  lisbon: "lisbonne",
  london: "londres",
  moscow: "moscou",
  roma: "rome",
  sevilla: "seville",
  singapore: "singapour",
  torino: "turin",
  vienna: "vienne",
  warsaw: "varsovie",
};

/** Whether two names are the same city: "London" and "Londres", "Eugene" and "Eugene, Oregon". */
export function sameCity(a: string, b: string): boolean {
  const words = (city: string) => {
    const name = plain(city)
      .replace(/[^\p{L}\d]+/gu, " ")
      .trim();
    return ` ${FRENCH_CITIES[name] ?? name} `;
  };
  const [one, other] = [words(a), words(b)];
  return one.includes(other) || other.includes(one);
}

/** What a PDF prints of its meeting. */
export type PrintedHeading = { days: PrintedDays[]; city: string | null };

/**
 * What the PDF prints that is not the competition's (#2984): its days outside it and its city.
 * Null when nothing differs; what one of the two does not give is never held against the PDF.
 */
export function printedElsewhere(
  printed: PrintedHeading,
  competition: { startsOn: string; endsOn: string; city: string | null },
): PrintedHeading | null {
  const days = printed.days.filter(
    ({ from, to }) => to < competition.startsOn || from > competition.endsOn,
  );
  const city =
    printed.city && competition.city && !sameCity(printed.city, competition.city)
      ? printed.city
      : null;
  return days.length > 0 || city ? { days, city } : null;
}
