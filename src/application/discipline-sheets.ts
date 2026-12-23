import { formatMark, parseMark, type MarkUnit } from "@/domain/discipline";
import {
  favourites,
  parseRecordYear,
  RECORD_SCOPES,
  recordGenders,
  SHEET_LIMITS,
  tidySheetText,
  type DisciplineRecord,
  type Favourite,
  type RecordScope,
} from "@/domain/discipline-sheet";
import type { Entry, EventGender, EventStatus } from "@/domain/event";
import type { EventOdds } from "@/domain/odds";

import { UseCaseError } from "./errors";

/** A discipline with the texts and records of its sheet (#1352). */
export type DisciplineSheetData = {
  name: string;
  unit: MarkUnit;
  lowerIsBetter: boolean;
  description: string | null;
  tip: string | null;
  records: DisciplineRecord[];
};

/** A record as the admin sets it; a null mark removes it. */
export type RecordInput = {
  gender: EventGender;
  scope: RecordScope;
  mark: number | null;
  holder: string;
  year: number;
};

/** Port: the sheets of the disciplines. Real adapter = Supabase, fake = in memory. */
export interface DisciplineSheetRepository {
  /** Every discipline with its sheet, in any order. */
  list(): Promise<DisciplineSheetData[]>;
  /** One discipline with its sheet; null when unknown. */
  get(name: string): Promise<DisciplineSheetData | null>;
  /** Writes the two texts (admin only); null clears one. */
  setTexts(
    name: string,
    texts: { description: string | null; tip: string | null },
  ): Promise<"saved" | "not_admin" | "unknown">;
  /** Sets a record, dated today, or removes it (admin only). */
  setRecord(name: string, record: RecordInput): Promise<"saved" | "not_admin" | "unknown">;
}

/** Every discipline with its sheet, for the back-office. */
export function listDisciplineSheets(ports: { sheets: DisciplineSheetRepository }) {
  return { execute: (): Promise<DisciplineSheetData[]> => ports.sheets.list() };
}

const outcome = (result: "saved" | "not_admin" | "unknown") => {
  if (result === "not_admin") throw new UseCaseError("NOT_ADMIN");
  if (result === "unknown") throw new UseCaseError("DISCIPLINE_NOT_FOUND");
};

/** The admin writes what a discipline is and a prediction tip: plain text, bounded. */
export function setDisciplineTexts(ports: { sheets: DisciplineSheetRepository }) {
  return {
    async execute(input: { name: string; description: string; tip: string }): Promise<void> {
      const description = tidySheetText(input.description);
      const tip = tidySheetText(input.tip);
      if (
        (description?.length ?? 0) > SHEET_LIMITS.description ||
        (tip?.length ?? 0) > SHEET_LIMITS.tip
      ) {
        throw new UseCaseError("DISCIPLINE_TEXT_TOO_LONG");
      }
      outcome(await ports.sheets.setTexts(input.name, { description, tip }));
    },
  };
}

/**
 * The admin sets a record of a discipline as typed in the form: its mark in the unit of the
 * discipline, its holder and its year. An empty mark removes the record.
 */
export function setDisciplineRecord(ports: { sheets: DisciplineSheetRepository }) {
  return {
    async execute(input: {
      name: string;
      gender: string;
      scope: string;
      mark: string;
      holder: string;
      year: string;
    }): Promise<void> {
      const sheet = await ports.sheets.get(input.name);
      if (!sheet) throw new UseCaseError("DISCIPLINE_NOT_FOUND");
      const gender = recordGenders(sheet.name).find((g) => g === input.gender);
      const scope = RECORD_SCOPES.find((s) => s === input.scope);
      if (!gender || !scope) throw new UseCaseError("RECORD_INVALID");
      if (input.mark.trim() === "") {
        outcome(
          await ports.sheets.setRecord(sheet.name, {
            gender,
            scope,
            mark: null,
            holder: "",
            year: 0,
          }),
        );
        return;
      }
      const mark = parseMark(input.mark, sheet.unit);
      const holder = tidySheetText(input.holder) ?? "";
      const year = parseRecordYear(input.year);
      if (
        mark === null ||
        mark <= 0 ||
        holder.length < 2 ||
        holder.length > SHEET_LIMITS.holder ||
        year === null
      ) {
        throw new UseCaseError("RECORD_INVALID");
      }
      outcome(await ports.sheets.setRecord(sheet.name, { gender, scope, mark, holder, year }));
    },
  };
}

/** A record as the sheet shows it. */
export type RecordView = {
  scope: RecordScope;
  mark: string;
  holder: string;
  year: number;
  updatedOn: string;
};

/** What the sheet of an event shows; each part may be empty, then the sheet leaves it out. */
export type DisciplineSheetView = {
  discipline: string;
  gender: EventGender;
  description: string | null;
  tip: string | null;
  /** The world record first, then the record of France. */
  records: RecordView[];
  /** The three favourites, before the event is finished. */
  favourites: Favourite[];
};

/**
 * The sheet of a discipline for one event (#1352): its texts, its records for the sex of the
 * event, and its favourites (shortest odds, else best season bests). Null for an unknown discipline.
 */
export function getDisciplineSheet(ports: { sheets: DisciplineSheetRepository }) {
  return {
    async execute(input: {
      event: { discipline: string; gender: EventGender; status: EventStatus; entries: Entry[] };
      odds: EventOdds | null;
    }): Promise<DisciplineSheetView | null> {
      const { event } = input;
      const sheet = await ports.sheets.get(event.discipline);
      if (!sheet) return null;
      const records = RECORD_SCOPES.flatMap((scope) =>
        sheet.records
          .filter((r) => r.scope === scope && r.gender === event.gender)
          .map((r): RecordView => ({
            scope,
            mark: formatMark(r.mark, sheet.unit),
            holder: r.holder,
            year: r.year,
            updatedOn: r.updatedOn,
          })),
      );
      return {
        discipline: sheet.name,
        gender: event.gender,
        description: sheet.description,
        tip: sheet.tip,
        records,
        favourites: event.status === "finished" ? [] : favourites(event.entries, sheet, input.odds),
      };
    },
  };
}
