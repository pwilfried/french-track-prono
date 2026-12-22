import type { Discipline } from "@/domain/discipline";
import {
  eventDiscipline,
  htmlLines,
  isCountedLevel,
  isRaceLevel,
  linkMeetingRows,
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

/** What the admin saves: a meeting and its list, replacing the list it had. */
export type RaceMeetingSave = {
  /** The meeting reopened; null: the one of the same name and day, or a new one. */
  meetingId: string | null;
  name: string;
  heldOn: string;
  level: RaceLevel;
  kind: MeetingKind;
  entries: { athleteId: string; event: string }[];
  records: { athleteId: string; discipline: string; kind: "pr" | "sb"; mark: string }[];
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
   * Creates the athletes, all or none, without a price: "duplicate" when one is already in the
   * catalogue, "invalid" when a field is out of bounds. Only an admin of the app.
   */
  createAthletes(
    athletes: AthleteToCreate[],
  ): Promise<
    { index: number; athleteId: string; slug: string }[] | "not_admin" | "duplicate" | "invalid"
  >;
  /** Keeps names read in files as variants of an athlete, so they link by themselves next time. */
  addNameVariants(
    variants: { athleteId: string; name: string }[],
  ): Promise<"saved" | "not_admin" | "invalid">;
  /** "results_kept": a start list cannot replace the results of the same meeting. */
  saveMeeting(
    meeting: RaceMeetingSave,
  ): Promise<{ meetingId: string } | "not_admin" | "unknown" | "results_kept">;
  /** The meetings of the past, latest first. */
  listMeetings(): Promise<RaceMeetingSummary[]>;
  findMeeting(meetingId: string): Promise<RaceMeetingFile | null>;
  deleteMeeting(meetingId: string): Promise<"saved" | "not_admin" | "unknown">;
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
}

/** What the admin drops or pastes: a file is read on the server, never kept. */
export type MeetingSource =
  | { kind: "text"; text: string }
  | { kind: "html"; bytes: Uint8Array }
  | { kind: "pdf"; bytes: Uint8Array };

/** The lines a source gives; the codes say why none. */
async function readSource(source: MeetingSource, reader: DocumentReader): Promise<MeetingRow[]> {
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
  const rows = readMeetingLines(lines);
  if (rows.length === 0) throw new UseCaseError("MEETING_EMPTY");
  return rows;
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

async function createConfirmed(
  ports: ImportPorts,
  toCreate: AthleteToCreate[],
): Promise<Map<number, string>> {
  if (toCreate.length === 0) return new Map();
  const created = await ports.races.createAthletes(toCreate);
  if (created === "not_admin") throw new UseCaseError("NOT_ADMIN");
  if (created === "duplicate" || created === "invalid") {
    throw new UseCaseError("MEETING_CREATE_INVALID");
  }
  return new Map(created.map((c) => [c.index, c.athleteId]));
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
 * are only proposed. Returns the meeting.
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
    }): Promise<string> {
      const header = meetingHeader(input);
      const rows = await readSource(input.source, ports.documents);
      const lines = linkMeetingRows(rows, await ports.races.catalogue());
      // Every check comes before the first write: a refused save leaves nothing behind (#2075).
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
      if (toCreate.length > 0 || nearLinked.size > 0) {
        const meetings = await ports.races.listMeetings();
        const same = input.meetingId
          ? meetings.find((m) => m.meetingId === input.meetingId)
          : meetings.find(
              (m) =>
                m.name.toLowerCase() === header.name.toLowerCase() && m.heldOn === header.heldOn,
            );
        if (input.meetingId && !same) throw new UseCaseError("MEETING_NOT_FOUND");
        if (same?.kind === "results" && header.kind === "start_list") {
          throw new UseCaseError("MEETING_RESULTS_KEPT");
        }
      }
      const created = await createConfirmed(ports, toCreate);
      if (nearLinked.size > 0) {
        const stored = await ports.races.addNameVariants(
          [...nearLinked].map(([index, a]) => ({
            athleteId: a.athleteId,
            name: lines[index]!.name,
          })),
        );
        if (stored === "not_admin") throw new UseCaseError("NOT_ADMIN");
        if (stored === "invalid") throw new UseCaseError("MEETING_CREATE_INVALID");
      }
      const kept = lines.flatMap((line, i): { line: MeetingLine; athleteId: string }[] => {
        if (line.status === "linked") return [{ line, athleteId: line.athlete.athleteId }];
        const madeId = created.get(i);
        if (madeId) return [{ line, athleteId: madeId }];
        const near = nearLinked.get(i);
        if (near) return [{ line, athleteId: near.athleteId }];
        const chosen = line.suggestions.find((a) => a.athleteId === input.links[i]);
        return chosen ? [{ line, athleteId: chosen.athleteId }] : [];
      });
      const entries = kept.flatMap(({ line, athleteId }) =>
        (line.events.length > 0 ? line.events : [""]).map((event) => ({ athleteId, event })),
      );
      const records = kept.flatMap(({ line, athleteId }) => {
        const discipline = line.events.length === 1 ? eventDiscipline(line.events[0]!) : null;
        if (!discipline) return [];
        return (["pr", "sb"] as const).flatMap((kind) => {
          const mark = kind === "pr" ? line.pb : line.sb;
          return mark ? [{ athleteId, discipline, kind, mark }] : [];
        });
      });
      const saved = await ports.races.saveMeeting({
        meetingId: input.meetingId,
        ...header,
        entries,
        records,
      });
      if (saved === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (saved === "unknown") throw new UseCaseError("MEETING_NOT_FOUND");
      if (saved === "results_kept") throw new UseCaseError("MEETING_RESULTS_KEPT");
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
