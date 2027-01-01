import type { Discipline } from "@/domain/discipline";
import { isParaEvent } from "@/domain/para-event";
import {
  eventDiscipline,
  htmlLines,
  isCountedLevel,
  isRaceLevel,
  linkMeetingRows,
  matchKey,
  MAX_CREATED_ATHLETES,
  nearMatchOf,
  newAthleteOf,
  MAX_FILE_BYTES,
  MAX_MEETING_NAME,
  MAX_PDF_PAGES,
  MAX_RACES,
  MEETING_KINDS,
  racesBySeason,
  readMeetingLines,
  readPastedMeeting,
  type CatalogueAthlete,
  type CountedLevel,
  type MeetingKind,
  type MeetingLine,
  type MeetingRow,
  type RaceCountRow,
  type RaceLevel,
  type SeasonRaces,
} from "@/domain/race-history";

import { athleteSlug } from "@/domain/start-list-import";
import type { PdfCell } from "@/domain/start-list-marks";

import { setAthleteRecord } from "./set-athlete-record";
import type { AthleteAdminRepository } from "./edit-athlete";
import { UseCaseError } from "./errors";

/** A meeting of the past, as the back-office lists it. */
export type RaceMeetingSummary = {
  meetingId: string;
  name: string;
  /** YYYY-MM-DD. */
  heldOn: string;
  level: RaceLevel;
  kind: MeetingKind;
};

/** A meeting with who ran, in which event. */
export type RaceMeetingFile = RaceMeetingSummary & {
  entries: { athleteId: string; slug: string; name: string; event: string }[];
};

/** A PB or SB read in a timing PDF, proposed on the athlete page. */
export type RecordProposal = {
  discipline: string;
  kind: "pr" | "sb";
  mark: string;
  meetingName: string;
};

/** An athlete of the catalogue, or one created by the same save (its line in `create`). */
export type AthleteRef = { athleteId: string } | { created: number };

/**
 * What the admin saves: a meeting and its list, replacing the list it had, with the athletes to
 * create and the name variants to keep. All or nothing (#2075).
 */
export type RaceMeetingSave = {
  /** The meeting reopened; null: the one of the same name and day, or a new one. */
  meetingId: string | null;
  name: string;
  heldOn: string;
  level: RaceLevel;
  kind: MeetingKind;
  entries: (AthleteRef & { event: string })[];
  records: (AthleteRef & { discipline: string; kind: "pr" | "sb"; mark: string })[];
  /** Unknown athletes to create, without a price (#1914). */
  create?: AthleteToCreate[];
  /** Names read in files, kept as variants of an athlete so they link by themselves next time. */
  variants?: { athleteId: string; name: string }[];
};

/** An unknown athlete to create from an import line (#1914). */
export type AthleteToCreate = {
  /** The line of the report it comes from. */
  index: number;
  name: string;
  countryCode: string;
  gender: "F" | "M";
  birthDate: string | null;
  slug: string;
};

type Write = Promise<"saved" | "not_admin">;

/**
 * Port: the races of the athletes (#1264). Real adapter = Supabase (admin session), fake = in
 * memory. Only an admin of the app writes; the counts are read by any signed-in player.
 */
export interface RaceHistoryRepository {
  /** Every athlete, to link the names of a file. */
  catalogue(): Promise<CatalogueAthlete[]>;
  /**
   * Creates the athletes, keeps the variants and saves the meeting, all or nothing (#2075).
   * "results_kept": a start list cannot replace the results of the same meeting; "duplicate": an
   * athlete to create is already in the catalogue; "invalid": a field is out of bounds.
   */
  saveMeeting(
    meeting: RaceMeetingSave,
  ): Promise<
    { meetingId: string } | "not_admin" | "unknown" | "results_kept" | "duplicate" | "invalid"
  >;
  /** The meetings of the past, latest first. */
  listMeetings(): Promise<RaceMeetingSummary[]>;
  findMeeting(meetingId: string): Promise<RaceMeetingFile | null>;
  deleteMeeting(meetingId: string): Promise<"saved" | "not_admin" | "unknown">;
  /**
   * Removes the athletes the last import of the meeting created (#2055), nobody else's.
   * "unknown": no such meeting, or nothing left to undo; "changed": one of them is used elsewhere
   * since.
   */
  undoImport(meetingId: string): Promise<"saved" | "not_admin" | "unknown" | "changed">;
  /** The races of an athlete, by season and level (seasons with none left out). */
  counts(athleteId: string): Promise<RaceCountRow[]>;
  /** Sets the races of a season and level to `count`: the difference is kept apart. */
  setCount(athleteId: string, season: number, level: CountedLevel, count: number): Write;
  proposals(athleteId: string): Promise<RecordProposal[]>;
  dismissProposal(athleteId: string, discipline: string, kind: "pr" | "sb"): Write;
  /** The race level of a competition of the game; null when unknown. */
  competitionLevel(slug: string): Promise<{ competitionId: string; level: RaceLevel } | null>;
  setCompetitionLevel(
    competitionId: string,
    level: RaceLevel,
  ): Promise<"saved" | "not_admin" | "unknown">;
}

/** Port: the text of a PDF, line by line, each line as its text items. Real = unpdf, fake = map. */
export interface DocumentReader {
  pdfLines(bytes: Uint8Array, maxPages: number): Promise<string[][] | "unreadable" | "too_long">;
  /** The same lines, each cell with its place: a table with empty cells is read by its columns. */
  pdfCells(bytes: Uint8Array, maxPages: number): Promise<PdfCell[][] | "unreadable" | "too_long">;
}

/** What the admin drops or pastes: a file is read on the server, never kept. */
export type MeetingSource =
  | { kind: "text"; text: string }
  | { kind: "html"; bytes: Uint8Array }
  | { kind: "pdf"; bytes: Uint8Array };

/**
 * The lines a source gives; the codes say why none. The para events are left out, like the relays: a
 * namesake in a wheelchair race would count one more race for an athlete of the game (#2918).
 */
async function readSource(source: MeetingSource, reader: DocumentReader): Promise<MeetingRow[]> {
  const rows = (await readRows(source, reader)).filter((row) => !isParaEvent(row.event));
  if (rows.length === 0) throw new UseCaseError("MEETING_EMPTY");
  return rows;
}

async function readRows(source: MeetingSource, reader: DocumentReader): Promise<MeetingRow[]> {
  if (source.kind === "text") {
    const read = readPastedMeeting(source.text);
    if ("error" in read) throw new UseCaseError(read.error);
    return read.rows;
  }
  if (source.bytes.length === 0) throw new UseCaseError("MEETING_EMPTY");
  if (source.bytes.length > MAX_FILE_BYTES) throw new UseCaseError("MEETING_FILE_TOO_BIG");
  let lines: string[][];
  if (source.kind === "pdf") {
    const read = await reader.pdfLines(source.bytes, MAX_PDF_PAGES);
    if (read === "too_long") throw new UseCaseError("MEETING_FILE_TOO_BIG");
    if (read === "unreadable") throw new UseCaseError("MEETING_FILE_UNREADABLE");
    lines = read;
  } else {
    let html: string;
    try {
      html = new TextDecoder("utf-8", { fatal: true }).decode(source.bytes);
    } catch {
      throw new UseCaseError("MEETING_FILE_UNREADABLE");
    }
    if (!/<(html|body|table)\b/i.test(html)) throw new UseCaseError("MEETING_FILE_UNREADABLE");
    lines = htmlLines(html);
  }
  return readMeetingLines(lines);
}

type ImportPorts = { races: RaceHistoryRepository; documents: DocumentReader };

/** The admin's choice for an unknown name: an athlete among the suggestions, or nothing. */
export type ManualLinks = Record<number, string>;

/**
 * The unknown lines the admin confirmed to create (#1914): their numbers in the report. Never
 * more than MAX_CREATED_ATHLETES, never a line the report did not mark as unknown.
 */
function planCreations(lines: MeetingLine[], indexes: number[]): AthleteToCreate[] {
  const chosen = [...new Set(indexes)];
  if (chosen.length > MAX_CREATED_ATHLETES) throw new UseCaseError("MEETING_CREATE_INVALID");
  return chosen.map((index): AthleteToCreate => {
    const line = lines[index];
    const fields = line ? newAthleteOf(line) : "incomplete";
    if (typeof fields === "string") throw new UseCaseError("MEETING_CREATE_INVALID");
    return { index, ...fields, slug: athleteSlug(fields.name) };
  });
}

/**
 * Reads the source and links its names to the catalogue: the report before saving (linked,
 * unknown with suggestions, duplicates counted once).
 */
export function previewRaceMeeting(ports: ImportPorts) {
  return {
    async execute(input: { source: MeetingSource }): Promise<MeetingLine[]> {
      const rows = await readSource(input.source, ports.documents);
      return linkMeetingRows(rows, await ports.races.catalogue());
    },
  };
}

function meetingHeader(input: { name: string; heldOn: string; level: string; kind: string }) {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (
    !name ||
    name.length > MAX_MEETING_NAME ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.heldOn) ||
    Number.isNaN(Date.parse(input.heldOn)) ||
    !isRaceLevel(input.level) ||
    !(MEETING_KINDS as string[]).includes(input.kind)
  ) {
    throw new UseCaseError("MEETING_INVALID");
  }
  return { name, heldOn: input.heldOn, level: input.level, kind: input.kind as MeetingKind };
}

/**
 * Reads the source again (nothing of the browser is trusted), links the names, adds the links the
 * admin chose by hand among the suggestions, then replaces the meeting's list. The PB and SB read
 * are proposed only when the admin took them (#2055). Returns the meeting.
 */
export function saveRaceMeeting(ports: ImportPorts) {
  return {
    async execute(input: {
      meetingId: string | null;
      name: string;
      heldOn: string;
      level: string;
      kind: string;
      source: MeetingSource;
      links: ManualLinks;
      /** Unknown lines to create as athletes, confirmed by the admin (#1914). */
      creates?: number[];
      /** Unknown lines the admin confirmed as their near match (#1914): linked, name kept. */
      nearLinks?: number[];
      /** The admin ticked « take the PB and SB read in the list » (#2055); else none is kept. */
      takeRecords?: boolean;
    }): Promise<string> {
      const header = meetingHeader(input);
      const rows = await readSource(input.source, ports.documents);
      const lines = linkMeetingRows(rows, await ports.races.catalogue());
      const toCreate = planCreations(lines, input.creates ?? []);
      const creating = new Set(toCreate.map((a) => a.index));
      const nearLinked = new Map<number, CatalogueAthlete>();
      for (const index of new Set(input.nearLinks ?? [])) {
        const line = lines[index];
        const near = line ? nearMatchOf(line) : null;
        if (!line || !near || creating.has(index)) throw new UseCaseError("MEETING_CREATE_INVALID");
        nearLinked.set(index, near);
      }
      const hasLink = lines.some(
        (line, i) =>
          line.status === "linked" ||
          creating.has(i) ||
          nearLinked.has(i) ||
          line.suggestions.some((a) => a.athleteId === input.links[i]),
      );
      if (!hasLink) throw new UseCaseError("MEETING_NONE_LINKED");
      const kept = lines.flatMap((line, i): { line: MeetingLine; who: AthleteRef }[] => {
        if (line.status === "linked") return [{ line, who: { athleteId: line.athlete.athleteId } }];
        if (creating.has(i)) return [{ line, who: { created: i } }];
        const near = nearLinked.get(i);
        if (near) return [{ line, who: { athleteId: near.athleteId } }];
        const chosen = line.suggestions.find((a) => a.athleteId === input.links[i]);
        return chosen ? [{ line, who: { athleteId: chosen.athleteId } }] : [];
      });
      const entries = kept.flatMap(({ line, who }) =>
        (line.events.length > 0 ? line.events : [""]).map((event) => ({ ...who, event })),
      );
      const records = (input.takeRecords ? kept : []).flatMap(({ line, who }) => {
        const discipline = line.events.length === 1 ? eventDiscipline(line.events[0]!) : null;
        if (!discipline) return [];
        return (["pr", "sb"] as const).flatMap((kind) => {
          const mark = kind === "pr" ? line.pb : line.sb;
          return mark ? [{ ...who, discipline, kind, mark }] : [];
        });
      });
      // Another spelling the admin linked, by the card or by hand, is recognised next time.
      const variants = kept.flatMap(({ line, who }) => {
        if (line.status === "linked" || !("athleteId" in who)) return [];
        const { athleteId } = who;
        const same = line.suggestions.some(
          (a) => a.athleteId === athleteId && matchKey(a.name) === matchKey(line.name),
        );
        return same ? [] : [{ athleteId, name: line.name }];
      });
      // One write: the athletes, the variants and the meeting are kept together or not at all.
      const saved = await ports.races.saveMeeting({
        meetingId: input.meetingId,
        ...header,
        entries,
        records,
        create: toCreate,
        // 100 at most per call; the others are asked about again.
        variants: variants.slice(0, 100),
      });
      if (saved === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (saved === "unknown") throw new UseCaseError("MEETING_NOT_FOUND");
      if (saved === "results_kept") throw new UseCaseError("MEETING_RESULTS_KEPT");
      if (saved === "duplicate" || saved === "invalid") {
        throw new UseCaseError("MEETING_CREATE_INVALID");
      }
      return saved.meetingId;
    },
  };
}

/** The meetings of the past, latest first. */
export function listRaceMeetings(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(): Promise<RaceMeetingSummary[]> {
      return (await ports.races.listMeetings()).sort(
        (a, b) => b.heldOn.localeCompare(a.heldOn) || a.name.localeCompare(b.name),
      );
    },
  };
}

/** One meeting, its athletes by name. */
export function getRaceMeeting(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(input: { meetingId: string }): Promise<RaceMeetingFile> {
      const meeting = await ports.races.findMeeting(input.meetingId);
      if (!meeting) throw new UseCaseError("MEETING_NOT_FOUND");
      return {
        ...meeting,
        entries: [...meeting.entries].sort(
          (a, b) => a.name.localeCompare(b.name) || a.event.localeCompare(b.event),
        ),
      };
    },
  };
}

export function deleteRaceMeeting(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(input: { meetingId: string }) {
      const outcome = await ports.races.deleteMeeting(input.meetingId);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("MEETING_NOT_FOUND");
    },
  };
}

/** Undoes the athletes created by the last import of a meeting (#2055). */
export function undoMeetingImport(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(input: { meetingId: string }) {
      const outcome = await ports.races.undoImport(input.meetingId);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("MEETING_NOT_FOUND");
      if (outcome === "changed") throw new UseCaseError("MEETING_UNDO_CHANGED");
    },
  };
}

/** The races of an athlete by season and level, and the PB and SB proposed by the files. */
export function getAthleteRaces(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(input: {
      athleteId: string;
    }): Promise<{ seasons: SeasonRaces[]; proposals: RecordProposal[] }> {
      const [rows, proposals] = await Promise.all([
        ports.races.counts(input.athleteId),
        ports.races.proposals(input.athleteId),
      ]);
      return { seasons: racesBySeason(rows), proposals };
    },
  };
}

/** The admin corrects the races of an athlete in a season and level (0 to 30). */
export function setAthleteRaceCount(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(input: { athleteId: string; season: string; level: string; count: string }) {
      const season = Number(input.season);
      const count = input.count.trim() === "" ? NaN : Number(input.count);
      if (
        !Number.isInteger(season) ||
        season < 2000 ||
        season > 2100 ||
        !isCountedLevel(input.level) ||
        !Number.isInteger(count) ||
        count < 0 ||
        count > MAX_RACES
      ) {
        throw new UseCaseError("RACE_COUNT_INVALID");
      }
      const outcome = await ports.races.setCount(input.athleteId, season, input.level, count);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
    },
  };
}

/**
 * The admin takes a proposed PB or SB (written as if typed, dated from the meeting's day when
 * known) or refuses it; either way the proposal goes.
 */
export function handleRecordProposal(ports: {
  races: RaceHistoryRepository;
  athletes: AthleteAdminRepository;
}) {
  return {
    async execute(input: {
      athleteId: string;
      discipline: Discipline | null;
      kind: string;
      take: boolean;
    }) {
      if (!input.discipline || (input.kind !== "pr" && input.kind !== "sb")) {
        throw new UseCaseError("DISCIPLINE_NOT_FOUND");
      }
      const kind = input.kind;
      if (input.take) {
        const proposal = (await ports.races.proposals(input.athleteId)).find(
          (p) => p.discipline === input.discipline!.name && p.kind === kind,
        );
        if (!proposal) throw new UseCaseError("MEETING_NOT_FOUND");
        await setAthleteRecord({ athletes: ports.athletes }).execute({
          athleteId: input.athleteId,
          discipline: input.discipline,
          kind,
          mark: proposal.mark,
          date: "",
        });
      }
      const outcome = await ports.races.dismissProposal(
        input.athleteId,
        input.discipline.name,
        kind,
      );
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
    },
  };
}

/** The admin sets the race level of a competition of the game. */
export function setCompetitionRaceLevel(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(input: { competitionId: string; level: string }) {
      if (!isRaceLevel(input.level)) throw new UseCaseError("MEETING_INVALID");
      const outcome = await ports.races.setCompetitionLevel(input.competitionId, input.level);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("COMPETITION_NOT_FOUND");
    },
  };
}

/** The race level of a competition of the game, for its edit page. */
export function getCompetitionRaceLevel(ports: { races: RaceHistoryRepository }) {
  return {
    async execute(input: { slug: string }) {
      const found = await ports.races.competitionLevel(input.slug);
      if (!found) throw new UseCaseError("COMPETITION_NOT_FOUND");
      return found;
    },
  };
}
