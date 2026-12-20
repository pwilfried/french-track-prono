// What we take from the public athlete page of World Athletics (#1392, written agreement of the
// owner; docs/decisions/athletes-world-athletics.md): the name, country and disciplines shown on
// the page (to check the link), and the PB and SB of each discipline, indoor and outdoor, with
// their date and meeting. No birth date, no photo, nothing else.

import { formatMark, parseMark, type MarkUnit } from "./discipline";
import { nameKey, type WikidataEntity } from "./wikidata-match";

export type Surface = "outdoor" | "indoor";

/** A PB or an SB read on the page, in our discipline and unit. */
export type WorldAthleticsMark = {
  discipline: string;
  surface: Surface;
  /** As we write marks ("10.85", "3:31.20"); a hand time keeps its tenth ("22.7"). */
  mark: string;
  value: number;
  /** "YYYY-MM-DD", or null when the page gives none. */
  date: string | null;
  /** "Meeting, Venue (CTY)", or what the page gives of it. */
  meeting: string | null;
};

export type WorldAthleticsPage = {
  id: string;
  name: string;
  countryCode: string;
  /** Our disciplines the page names for the athlete (header and PB table). */
  disciplines: string[];
  personalBests: WorldAthleticsMark[];
  /** The season the SB table shows (the athlete's latest), null without one. */
  season: number | null;
  seasonBests: WorldAthleticsMark[];
};

/**
 * World Athletics disciplines → ours, by the label of the page without « Men's » / « Women's »
 * (lower case, « 10,000 » read « 10000 »). Written by hand; relays are left aside.
 */
export const WORLD_ATHLETICS_DISCIPLINES: Record<string, { name: string; unit: MarkUnit }> = {
  "50 metres": { name: "50 m", unit: "time" },
  "60 metres": { name: "60 m", unit: "time" },
  "100 metres": { name: "100 m", unit: "time" },
  "150 metres": { name: "150 m", unit: "time" },
  "200 metres": { name: "200 m", unit: "time" },
  "300 metres": { name: "300 m", unit: "time" },
  "400 metres": { name: "400 m", unit: "time" },
  "60 metres hurdles": { name: "60 m haies", unit: "time" },
  "100 metres hurdles": { name: "100 m haies", unit: "time" },
  "110 metres hurdles": { name: "110 m haies", unit: "time" },
  "400 metres hurdles": { name: "400 m haies", unit: "time" },
  "800 metres": { name: "800 m", unit: "time" },
  "1000 metres": { name: "1000 m", unit: "time" },
  "1500 metres": { name: "1500 m", unit: "time" },
  "one mile": { name: "Mile", unit: "time" },
  mile: { name: "Mile", unit: "time" },
  "2000 metres": { name: "2000 m", unit: "time" },
  "3000 metres": { name: "3000 m", unit: "time" },
  "3000 metres steeplechase": { name: "3000 m steeple", unit: "time" },
  "5000 metres": { name: "5000 m", unit: "time" },
  "10000 metres": { name: "10 000 m", unit: "time" },
  "10 kilometres": { name: "10 km route", unit: "time" },
  "10 kilometres road": { name: "10 km route", unit: "time" },
  "half marathon": { name: "Semi-marathon", unit: "time" },
  marathon: { name: "Marathon", unit: "time" },
  "20 kilometres race walk": { name: "20 km marche", unit: "time" },
  "35 kilometres race walk": { name: "35 km marche", unit: "time" },
  "high jump": { name: "Saut en hauteur", unit: "distance" },
  "pole vault": { name: "Saut à la perche", unit: "distance" },
  "long jump": { name: "Saut en longueur", unit: "distance" },
  "triple jump": { name: "Triple saut", unit: "distance" },
  "shot put": { name: "Lancer du poids", unit: "distance" },
  "discus throw": { name: "Lancer du disque", unit: "distance" },
  "hammer throw": { name: "Lancer du marteau", unit: "distance" },
  "javelin throw": { name: "Javelot", unit: "distance" },
  pentathlon: { name: "Pentathlon", unit: "points" },
  heptathlon: { name: "Heptathlon", unit: "points" },
  decathlon: { name: "Décathlon", unit: "points" },
};

const WORLD_ATHLETICS_UNITS = new Map(
  Object.values(WORLD_ATHLETICS_DISCIPLINES).map((d) => [d.name, d.unit]),
);

/** Disciplines run indoors only: a row that does not say its surface is indoor. */
const INDOOR_ONLY = new Set(["50 m", "60 m", "60 m haies", "Pentathlon"]);

const UNDEFINED = "$undefined";

/** Our discipline for a label of the page ("Women's 100 metres"), or null. */
export function worldAthleticsDiscipline(label: string): { name: string; unit: MarkUnit } | null {
  const key = label
    .toLowerCase()
    .replace(/^(men|women)['’]s\s+/, "")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
  return WORLD_ATHLETICS_DISCIPLINES[key] ?? null;
}

/** The data of a Next.js page: the self.__next_f chunks, joined. */
function flightData(html: string): string {
  const chunks: string[] = [];
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      chunks.push(JSON.parse(match[1]) as string);
    } catch {
      // A chunk that is not a JSON string is not data.
    }
  }
  return chunks.join("");
}

/** Every JSON line of the data ("27:[…]"); the others (text, imports) are skipped. */
function flightValues(data: string): unknown[] {
  const values: unknown[] = [];
  for (const line of data.split("\n")) {
    const match = /^[0-9a-f]+:([[{].*)$/.exec(line);
    if (!match) continue;
    try {
      values.push(JSON.parse(match[1]));
    } catch {
      // Not a JSON line.
    }
  }
  return values;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function* objects(value: unknown): Generator<Json> {
  if (Array.isArray(value)) {
    for (const item of value) yield* objects(item);
  } else if (isObject(value)) {
    yield value;
    for (const item of Object.values(value)) yield* objects(item);
  }
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value !== UNDEFINED && value.trim() !== "" ? value.trim() : null;

/** A row of a table → our mark, or null (relay, unknown discipline, wind-aided, unreadable). */
function markOf(row: Json): WorldAthleticsMark | null {
  const label = text(row.discipline);
  const discipline = label ? worldAthleticsDiscipline(label) : null;
  if (!discipline || row.notLegal === true) return null;
  const surface: Surface | null =
    row.environment === "indoor" || row.environment === "outdoor"
      ? row.environment
      : INDOOR_ONLY.has(discipline.name)
        ? "indoor"
        : null;
  if (!surface) return null;
  const result = text(row.result);
  if (!result) return null;
  // "22.7h": a hand time; "8,909": points with a thousands comma; "9.58A": at altitude.
  const hand = discipline.unit === "time" && /h$/i.test(result);
  const plain = result
    .replace(/[a-z*]+$/i, "")
    .replace(discipline.unit === "points" ? /[,\s]/g : /\s/g, "");
  const value = parseMark(plain, discipline.unit);
  if (value === null || !(value > 0)) return null;
  const date = text(row.dateIso);
  const meeting = [text(row.competitionName), text(row.venueDisplayName)]
    .filter((part) => part !== null)
    .join(", ");
  return {
    discipline: discipline.name,
    surface,
    mark: hand ? plain : formatMark(value, discipline.unit),
    value,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    meeting: meeting ? meeting.slice(0, 200) : null,
  };
}

/** The best mark per discipline and surface, in the order of the page. */
function bestOf(rows: unknown[]): WorldAthleticsMark[] {
  const best = new Map<string, WorldAthleticsMark>();
  for (const row of rows) {
    if (!isObject(row)) continue;
    const mark = markOf(row);
    if (!mark) continue;
    const key = `${mark.discipline}|${mark.surface}`;
    const kept = best.get(key);
    const lower = WORLD_ATHLETICS_UNITS.get(mark.discipline) === "time";
    if (!kept || (lower ? mark.value < kept.value : mark.value > kept.value)) best.set(key, mark);
  }
  return [...best.values()];
}

/** A table of the page: its title says which (« Personal bests », « Seasons' bests »). */
function table(values: unknown[], title: RegExp): Json | null {
  for (const value of values) {
    for (const object of objects(value)) {
      const labels = object.labels;
      if (Array.isArray(object.rows) && isObject(labels) && title.test(String(labels.cmsTitle))) {
        return object;
      }
    }
  }
  return null;
}

/**
 * Reads the bests page of an athlete (…/athletes/_-<id>/bests). Null when the page has no athlete
 * data: World Athletics changed its pages, the caller stops without writing anything.
 */
export function readWorldAthleticsPage(html: string): WorldAthleticsPage | null {
  const values = flightValues(flightData(html));
  let identity: Json | null = null;
  for (const value of values) {
    for (const object of objects(value)) {
      if (object.eventType === "view_athlete" && isObject(object.properties)) {
        identity = object.properties;
        break;
      }
    }
    if (identity) break;
  }
  const id = identity ? text(identity.athlete_id) : null;
  const name = identity ? text(identity.athlete_name) : null;
  const country = identity ? text(identity.athlete_country) : null;
  if (!identity || !id || !/^[1-9]\d{0,11}$/.test(id) || !name || !country) return null;

  const bests = table(values, /personal best/i);
  const seasons = table(values, /season/i);
  if (!bests) return null;
  const personalBests = bestOf(bests.rows as unknown[]);
  const selected = seasons ? Number(text(seasons.selectedSeason)) : NaN;
  const season = Number.isInteger(selected) && selected > 1900 ? selected : null;
  const seasonBests =
    seasons && season !== null
      ? bestOf(seasons.rows as unknown[]).filter((m) => !m.date || m.date.startsWith(`${season}-`))
      : [];

  const named = (text(identity.athlete_disciplines) ?? "")
    .split(",")
    .flatMap((label) => worldAthleticsDiscipline(label)?.name ?? []);
  const disciplines = [...new Set([...named, ...personalBests.map((m) => m.discipline)])];
  return {
    id,
    name: name.slice(0, 200),
    countryCode: country.toUpperCase().slice(0, 3),
    disciplines,
    personalBests,
    season,
    seasonBests,
  };
}

/** The number at the end of the address of an athlete page on worldathletics.org. */
export const WORLD_ATHLETICS_ID = /^[1-9][0-9]{0,11}$/;

/**
 * The page id the admin typed: the number alone, or the address of the page
 * (`…/athletes/france/firstname-lastname-14000001`, `…/athletes/_-14000001/bests`); null when
 * neither.
 */
export function worldAthleticsIdOf(typed: string): string | null {
  const text = typed.trim();
  if (WORLD_ATHLETICS_ID.test(text)) return text;
  const fromAddress =
    /worldathletics\.org\/(?:[a-z]{2}\/)?athletes\/(?:[^/?#\s]+\/)?[^/?#\s]*-([1-9][0-9]{0,11})(?:[/?#]|$)/i.exec(
      text,
    );
  return fromAddress ? fromAddress[1] : null;
}

/** The World Athletics ids of a Wikidata item (P1146), old IAAF ones included, page order. */
export function worldAthleticsIdsOf(entity: WikidataEntity): string[] {
  const ids: string[] = [];
  for (const statement of entity.claims?.P1146 ?? []) {
    if (statement.rank === "deprecated") continue;
    const value = statement.mainsnak?.datavalue?.value;
    if (typeof value === "string" && WORLD_ATHLETICS_ID.test(value) && !ids.includes(value)) {
      ids.push(value);
    }
  }
  return ids;
}

/**
 * Is this page surely our athlete (#1392)? Same name (without accents nor case, in any order of
 * the words: World Athletics writes « Inès FICTIVE »), same country, and at least one of our
 * disciplines on the page. An athlete with no discipline yet cannot be sure.
 */
export function isSureWorldAthleticsMatch(
  athlete: { name: string; countryCode: string; disciplines: string[] },
  page: Pick<WorldAthleticsPage, "name" | "countryCode" | "disciplines">,
): boolean {
  const words = (name: string) => nameKey(name).split(" ").sort().join(" ");
  return (
    words(athlete.name) === words(page.name) &&
    athlete.countryCode.trim().toUpperCase() === page.countryCode &&
    athlete.disciplines.some((d) => page.disciplines.includes(d))
  );
}
