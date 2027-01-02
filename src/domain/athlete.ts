import type { EventGender } from "./event";

export type RecordKind = "pr" | "sb" | "wr" | "wb";

/** A record of an athlete in a discipline. */
export type AthleteRecord = {
  discipline: string;
  kind: RecordKind;
  mark: string;
  /** YYYY-MM-DD, or null when unknown. */
  date: string | null;
  meeting: string | null;
};

/** A record as the athlete page shows it, with its source and never « à vérifier » (#2500). */
export type SheetRecord = AthleteRecord & {
  /**
   * Where the mark comes from; absent or null when unknown. A « wikidata » (#1197) or
   * « world_athletics » (#1392) mark is credited. The date of a « start_list » mark (#2921) only
   * says its season: the PDF does not tell the day.
   */
  source?: "admin" | "results" | "wikidata" | "world_athletics" | "start_list" | null;
  /** Outdoor or indoor (#1968); absent means outdoor. */
  surface?: "outdoor" | "indoor";
};

/** Everything the athlete page shows: records only, no results (owner's decision, #679). */
export type AthleteSheet = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  gender: EventGender;
  /** The athlete's disciplines, the main one first. */
  disciplines: string[];
  /** Price in the Manager catalogue; null when not in it. */
  managerPrice: number | null;
  /** The Wikipedia page (French, else English); absent or null when the athlete has none (#1197). */
  wikipediaUrl?: string | null;
  records: SheetRecord[];
};

/** One block of the athlete page: the PB and the SB of the current season in a discipline. */
export type DisciplineRecords = {
  discipline: string;
  /** The athlete's main discipline. */
  main: boolean;
  /** Outdoor PB and SB. */
  pb: SheetRecord | null;
  sb: SheetRecord | null;
  /** Indoor PB and SB (#1968). */
  indoorPb: SheetRecord | null;
  indoorSb: SheetRecord | null;
};

/**
 * The outdoor PB of the main discipline, the one the level is read from (#2499): indoor marks never
 * count there (docs/decisions/athletes-world-athletics.md). Null without one.
 */
export function mainOutdoorPb(
  sheet: Pick<AthleteSheet, "disciplines" | "records">,
): SheetRecord | null {
  return (
    sheet.records.find(
      (r) => r.discipline === sheet.disciplines[0] && r.kind === "pr" && r.surface !== "indoor",
    ) ?? null
  );
}

/** An SB equal to the PB is the same mark: it is not repeated (#938). */
const sbOf = (pb: SheetRecord | null, sb: SheetRecord | null) =>
  sb && pb && sb.mark === pb.mark ? null : sb;

/**
 * The blocks of the athlete page (#679): one per discipline with a PB or an SB of `season` (an SB
 * dated an earlier year is stale; one without a date is kept). The athlete's disciplines come
 * first in their order (the main one at the top), then any other by its latest record. A season
 * best equal to the personal best is the same mark: it is not repeated (#938).
 */
export function disciplineRecords(
  sheet: Pick<AthleteSheet, "disciplines" | "records">,
  season: number,
): DisciplineRecords[] {
  const blocks = new Map<string, DisciplineRecords & { latest: string }>();
  for (const record of sheet.records) {
    if (record.kind !== "pr" && record.kind !== "sb") continue;
    if (record.kind === "sb" && record.date && Number(record.date.slice(0, 4)) !== season) continue;
    const block = blocks.get(record.discipline) ?? {
      discipline: record.discipline,
      main: sheet.disciplines[0] === record.discipline,
      pb: null,
      sb: null,
      indoorPb: null,
      indoorSb: null,
      latest: "",
    };
    const indoor = record.surface === "indoor";
    const key = record.kind === "pr" ? "pb" : "sb";
    block[indoor ? (key === "pb" ? "indoorPb" : "indoorSb") : key] = record;
    if ((record.date ?? "") > block.latest) block.latest = record.date ?? "";
    blocks.set(record.discipline, block);
  }
  const rank = (discipline: string) => {
    const at = sheet.disciplines.indexOf(discipline);
    return at < 0 ? sheet.disciplines.length : at;
  };
  return [...blocks.values()]
    .sort(
      (a, b) =>
        rank(a.discipline) - rank(b.discipline) ||
        b.latest.localeCompare(a.latest) ||
        a.discipline.localeCompare(b.discipline),
    )
    .map(({ discipline, main, pb, sb, indoorPb, indoorSb }) => ({
      discipline,
      main,
      pb,
      sb: sbOf(pb, sb),
      indoorPb,
      indoorSb: sbOf(indoorPb, indoorSb),
    }));
}
