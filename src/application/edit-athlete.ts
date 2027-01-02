import type { AthleteRecord } from "@/domain/athlete";
import type { DisciplineProposal, RaceEvidence } from "@/domain/athlete-discipline-deduction";
import type { AthleteDraft } from "@/domain/athlete-import";
import type { EventGender } from "@/domain/event";
import {
  ATHLETE_CONDITIONS,
  type AthleteCondition,
  type SeasonParticipation,
} from "@/domain/manager-price";
import type { SafeLink } from "@/domain/wikidata-safe-link";
import { athleteSlug } from "@/domain/start-list-import";
import { worldAthleticsIdOf } from "@/domain/world-athletics";

import { UseCaseError } from "./errors";
import type { WorldAthleticsCandidate, WorldAthleticsStatus } from "./world-athletics-update";

export type AthleteSummary = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  gender: EventGender;
};

/** An athlete of the back-office list, with the names of their disciplines (for the filters). */
export type AthleteListItem = AthleteSummary & {
  disciplines: string[];
  mainDiscipline: string | null;
  managerPrice: number | null;
  /** The other spellings an admin linked to the athlete; left out when there is none (#2924). */
  variants?: string[];
  /** A relay team (kind "team"); set by the real list, which the program import reads. */
  team?: boolean;
};

export type WikidataStatus = "unknown" | "linked" | "to_review" | "absent";

/** An item of Wikidata the script found for an athlete it could not link alone (#1196). */
export type WikidataCandidate = {
  wikidataId: string;
  label: string;
  description: string | null;
  /** YYYY-MM-DD, or null when the item has none. */
  birthDate: string | null;
  countryCode: string | null;
};

/** An athlete to link by hand, with the items to choose from (possibly none). */
export type WikidataReview = AthleteSummary & { candidates: WikidataCandidate[] };

const WIKIDATA_ITEM = /^Q[1-9][0-9]*$/;

/** An athlete the World Athletics run could not link alone, with the pages to choose from (#1392). */
export type WorldAthleticsReview = AthleteSummary & { candidates: WorldAthleticsCandidate[] };

/** Where a record comes from; null for an old row we cannot trace. */
export type RecordSource =
  | "admin"
  | "results"
  | "wikidata"
  | "world_athletics"
  /** The PB or SB printed in the start list PDF of a program (#2921). */
  | "start_list";

/** A record of the back-office: `verified` when typed by the admin, protected from the sources. */
export type FileRecord = AthleteRecord & { source?: RecordSource | null; verified?: boolean };

/** What the admin chooses for a gap: keep the manual value, take the value read, or undo. */
export const RECORD_GAP_CHOICES = ["keep", "take", "reopen"] as const;
export type RecordGapChoice = (typeof RECORD_GAP_CHOICES)[number];

/**
 * A value a source read for a record the admin typed, different from it (#1319). `settled` is
 * null while it waits; "kept" gives no more alert while the value read does not change; "taken"
 * put the value read in place of the manual one.
 */
export type RecordGap = {
  discipline: string;
  kind: "pr" | "sb";
  source: "wikidata" | "world_athletics";
  mark: string;
  /** YYYY-MM-DD, or null when the source gives none. */
  date: string | null;
  meeting: string | null;
  /** When the source read it (ISO timestamp). */
  readAt: string;
  settled: "kept" | "taken" | null;
};

/** An open gap, with its athlete: the « À faire » of the dashboard. */
export type OpenRecordGap = RecordGap & AthleteSummary;

/** What the back-office shows of an athlete. */
export type AthleteFile = AthleteSummary & {
  disciplines: { discipline: string; isPrimary: boolean }[];
  records: FileRecord[];
  /** Price in the French Track Manager catalogue (#421); null keeps them out of it. */
  managerPrice: number | null;
  /** What the suggested Manager price reads besides the marks (#1028). */
  condition: AthleteCondition;
  /** The link to Wikidata: the item (`Q…`) only when `wikidataStatus` is "linked". */
  wikidataStatus: WikidataStatus;
  wikidataId: string | null;
  /** The link to World Athletics (#1392): the page id only when `worldAthleticsStatus` is "linked". */
  worldAthleticsStatus: WorldAthleticsStatus;
  worldAthleticsId: string | null;
  /** Disciplines read on Wikidata, proposed when the athlete has none yet. */
  suggestedDisciplines: string[];
  /** The other spellings the imports recognise, by name; left out when there is none (#3344). */
  variants?: string[];
};

/** What the back-office asks of the athlete list: filters, a name search and a page size. */
export type AthleteSearch = {
  query: string;
  discipline?: string;
  gender?: EventGender;
  country?: string;
  limit: number;
};

type Write = Promise<"saved" | "not_admin">;

/** The data quality counters of the athlete list (#1318); each one filters the list. */
export type AthleteQuality = "to_link" | "duplicates" | "no_discipline" | "no_price" | "no_record";

/** One side of a possible duplicate. */
export type DuplicateSide = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  discipline: string | null;
  /** Linked to Wikidata (otherwise created by hand). */
  fromWikidata: boolean;
  /** Start lists the athlete is on: the more used one is kept by a merge. */
  entries: number;
  /** Predictions that name the athlete (#2016): what a merge would move. */
  predictions: number;
};

/** A possible duplicate: the two files, why, and how many are left to review. */
export type AthleteDuplicate = {
  remaining: number;
  /** Same name to the letter (country or discipline differ), or only to an accent or a case. */
  sameSpelling: boolean;
  a: DuplicateSide;
  b: DuplicateSide;
};

/** What the Manager price of an athlete is made from (#2653): a part of their file. */
export type AthletePricingFile = AthleteSummary &
  Pick<AthleteFile, "disciplines" | "managerPrice" | "condition"> & {
    /** The outdoor PB and SB, of every discipline. */
    records: Pick<AthleteRecord, "discipline" | "kind" | "mark" | "date">[];
  };

/** One season of an athlete's participation (#1265). */
export type AthleteSeasonParticipation = SeasonParticipation & { athleteId: string };

/** What keeps an athlete from being deleted (#1214). */
export type AthleteUse = "entries" | "performances" | "predictions" | "manager";

/** Where a merge would put the same athlete twice: one event, or one Manager league. */
export type AthleteMergeConflict =
  | { kind: "event"; competition: string; discipline: string; gender: EventGender }
  | { kind: "manager"; league: string };

/** Port: athletes in the back-office. Real adapter = Supabase (admin session), fake = in memory. */
export interface AthleteAdminRepository {
  /** Every athlete, in any order. */
  list(): Promise<AthleteListItem[]>;
  /**
   * The first `limit` athletes that match, best name match first (see searchAthletes), and how many
   * match in all. The search runs in the database: nobody loads every athlete to filter them.
   */
  search(input: AthleteSearch): Promise<{ items: AthleteListItem[]; total: number }>;
  /** The countries of the athletes, each once, sorted. */
  countries(): Promise<string[]>;
  /** How many athletes each data quality counter holds (#1318). */
  qualityCounts(): Promise<Record<AthleteQuality, number>>;
  /** The first `limit` athletes behind a counter, by name, and how many there are in all. */
  searchByQuality(
    kind: AthleteQuality,
    limit: number,
  ): Promise<{ items: AthleteListItem[]; total: number }>;
  /** The first possible duplicate not yet reviewed; null when none is left. */
  nextDuplicate(): Promise<AthleteDuplicate | null>;
  /** Remembers the two athletes are not the same person; `undo` takes it back. */
  markNotDuplicate(aId: string, bId: string, undo?: boolean): Write;
  /**
   * The race history events of athletes without a discipline that look like a discipline name:
   * at most `limit` athletes (#1318). The rule that decides is `deduceDisciplines`.
   */
  disciplineEvidence(limit: number): Promise<RaceEvidence[]>;
  /**
   * Writes the proposed disciplines, only to athletes who have none and only when the race history
   * shows them by their exact name (checked again here). `batch` is null when nothing was written.
   * Refused when more than MAX_DEDUCED_ATHLETES athletes are sent or another action is running.
   */
  applyDeducedDisciplines(
    proposals: DisciplineProposal[],
  ): Promise<{ batch: string | null; applied: number } | "not_admin" | "busy" | "too_many">;
  /** Takes a batch back, once; returns how many athletes lost the disciplines it gave them. */
  undoDeducedDisciplines(batch: string): Promise<number | "not_admin" | "busy">;
  /**
   * Links the athletes to the item proposed, only when each is still to review with that single
   * candidate, the same country and the same name (checked again here). `batch` is null when
   * nothing was linked. Refused when more than MAX_SAFE_LINKS are sent or another action runs.
   */
  linkSafeWikidata(
    links: SafeLink[],
  ): Promise<{ batch: string | null; applied: number } | "not_admin" | "busy" | "too_many">;
  /** Takes a batch back, once; returns how many athletes were unlinked. */
  undoSafeWikidata(batch: string): Promise<number | "not_admin" | "busy">;
  /** One athlete with disciplines and records; null if unknown. */
  find(slug: string): Promise<AthleteFile | null>;
  /**
   * What prices every athlete, in any order, read in bulk (#2653): the back-office prices the whole
   * catalogue at once. Empty for anyone but an admin.
   */
  pricingFiles(): Promise<AthletePricingFile[]>;
  update(
    athleteId: string,
    fields: { name: string; countryCode: string; gender: EventGender },
  ): Write;
  /** Adds a new athlete; the slug gets a number if taken. Returns the slug kept. */
  create(fields: {
    name: string;
    countryCode: string;
    gender: EventGender;
    slug: string;
  }): Promise<{ athleteId: string; slug: string } | "not_admin">;
  /** Adds a discipline, or changes whether it is the main one (one main per athlete). */
  setDiscipline(athleteId: string, discipline: string, isPrimary: boolean): Write;
  removeDiscipline(athleteId: string, discipline: string): Write;
  setPrice(athleteId: string, price: number | null): Write;
  /**
   * The races and the classed competitions where the main event was on the programme, by season
   * (#1265): one athlete, or every athlete when null.
   */
  participation(athleteId: string | null): Promise<AthleteSeasonParticipation[]>;
  /** The current season and the classed competitions of the game already over in it (#1265). */
  pricingSeason(): Promise<{ currentSeason: number; gamesPlayed: number }>;
  /** The athletes bought in a Manager league still running: they keep their price (#1265). */
  frozen(): Promise<string[]>;
  /**
   * The athletes the bulk prices may touch (#2520): at least one Diamond League, championship or
   * Tour Gold run, in any season up to the current one.
   */
  priceEligible(): Promise<string[]>;
  /**
   * Sets many Manager prices at once; an athlete bought in a league still running keeps theirs,
   * and one who is not eligible (`priceEligible`) is left as they are.
   */
  applyPrices(
    prices: { athleteId: string; price: number }[],
  ): Promise<{ updated: number; frozen: number } | "not_admin">;
  /**
   * Gives the proposed prices to athletes who have none (#2010); a price already set is never
   * overwritten, and an athlete who is not eligible gets none. `batch` is null when nothing was
   * written. Refused when more than 200 athletes are sent or another action is running.
   */
  applyProposedPrices(
    prices: { athleteId: string; price: number }[],
  ): Promise<{ batch: string | null; applied: number } | "not_admin" | "busy" | "too_many">;
  /** Takes a batch of proposed prices back, once; returns how many athletes lost their price. */
  undoProposedPrices(batch: string): Promise<number | "not_admin" | "busy">;
  setManagerProfile(athleteId: string, profile: { condition: AthleteCondition }): Write;
  /** Sets a PR or SB; a null mark removes it. */
  setRecord(
    athleteId: string,
    record: {
      discipline: string;
      kind: "pr" | "sb";
      mark: string | null;
      value: number | null;
      date: string | null;
    },
  ): Write;
  /** The athletes "to_review", with their candidates. */
  listToReview(): Promise<WikidataReview[]>;
  /** Every gap of one athlete, open or settled (#1319). */
  recordGaps(athleteId: string): Promise<RecordGap[]>;
  /** The gaps of every athlete still to settle. */
  openRecordGaps(): Promise<OpenRecordGap[]>;
  /** Keeps, takes or reopens a gap; "unknown" when there is nothing to do. */
  settleRecordGap(
    athleteId: string,
    gap: { discipline: string; kind: "pr" | "sb" },
    choice: RecordGapChoice,
  ): Promise<"saved" | "not_admin" | "unknown">;
  /** Links the athlete to an item; "taken" when another athlete already has it. */
  linkWikidata(athleteId: string, wikidataId: string): Promise<"saved" | "not_admin" | "taken">;
  /** Undoes the link: the athlete is searched again at the next run. */
  unlinkWikidata(athleteId: string): Write;
  /** Says the athlete has no item: never searched again. */
  markAbsentFromWikidata(athleteId: string): Write;
  /** The athletes "to_review" on World Athletics, with their pages (#1392). */
  listWorldAthleticsToReview(): Promise<WorldAthleticsReview[]>;
  /** Links the athlete to a page; "taken" when another athlete already has it. */
  linkWorldAthletics(
    athleteId: string,
    worldAthleticsId: string,
  ): Promise<"saved" | "not_admin" | "taken">;
  /** Undoes the link: the athlete is searched again, without what the page gave. */
  unlinkWorldAthletics(athleteId: string): Write;
  /** Says the athlete has no page: never read again. */
  markAbsentFromWorldAthletics(athleteId: string): Write;
  /** Forgets a spelling linked by mistake: the next import asks about it again (#3344). */
  removeVariant(athleteId: string, name: string): Write;
  /** Creates the athletes of a pasted list in one go (#1214); returns how many. */
  importMany(drafts: AthleteDraft[]): Promise<number | "not_admin">;
  /** What the athlete is used in; empty when they can be deleted. */
  uses(athleteId: string): Promise<AthleteUse[]>;
  /** Deletes an athlete never used. */
  remove(athleteId: string): Promise<"saved" | "not_admin" | "unknown" | "in_use">;
  /** Where merging `fromId` into `intoId` would put the same athlete twice. */
  mergeConflicts(fromId: string, intoId: string): Promise<AthleteMergeConflict[]>;
  /**
   * Moves everything of `fromId` to `intoId`, then deletes `fromId`, in one transaction; returns
   * the slug kept.
   */
  merge(
    fromId: string,
    intoId: string,
  ): Promise<{ slug: string } | "not_admin" | "unknown" | "same" | "conflict">;
}

const allowed = async (write: Write) => {
  if ((await write) === "not_admin") throw new UseCaseError("NOT_ADMIN");
};

/** Name, country and category as the admin typed them, checked; null when invalid. */
function identity(input: { name: string; countryCode: string; gender: string }) {
  const name = input.name.trim();
  const countryCode = input.countryCode.trim().toUpperCase();
  if (!name || !/^[A-Z]{3}$/.test(countryCode) || !["F", "M", "X"].includes(input.gender)) {
    return null;
  }
  return { name, countryCode, gender: input.gender as EventGender };
}

/** The admin creates an athlete with their main discipline; returns the athlete's slug. */
export function createAthlete(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: {
      name: string;
      countryCode: string;
      gender: string;
      discipline: string;
    }): Promise<string> {
      const fields = identity(input);
      if (!fields || !athleteSlug(fields.name)) throw new UseCaseError("ATHLETE_INVALID");
      if (!input.discipline) throw new UseCaseError("DISCIPLINE_NOT_FOUND");
      const created = await ports.athletes.create({ ...fields, slug: athleteSlug(fields.name) });
      if (created === "not_admin") throw new UseCaseError("NOT_ADMIN");
      await allowed(ports.athletes.setDiscipline(created.athleteId, input.discipline, true));
      return created.slug;
    },
  };
}

/** The admin corrects the name, country or gender of an athlete. */
export function editAthlete(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string; name: string; countryCode: string; gender: string }) {
      const fields = identity(input);
      if (!fields) throw new UseCaseError("ATHLETE_INVALID");
      await allowed(ports.athletes.update(input.athleteId, fields));
    },
  };
}

/** The admin adds a discipline to an athlete, removes it, or makes it the main one. */
export function editAthleteDiscipline(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: {
      athleteId: string;
      discipline: string;
      action: "add" | "main" | "remove";
    }) {
      if (!input.discipline) throw new UseCaseError("DISCIPLINE_NOT_FOUND");
      await allowed(
        input.action === "remove"
          ? ports.athletes.removeDiscipline(input.athleteId, input.discipline)
          : ports.athletes.setDiscipline(
              input.athleteId,
              input.discipline,
              input.action === "main",
            ),
      );
    },
  };
}

/** The admin sets the Manager price of an athlete (whole credits); an empty price removes it. */
export function setAthletePrice(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string; price: string }) {
      const typed = input.price.trim();
      const price = typed === "" ? null : Number(typed);
      if (price !== null && !(Number.isInteger(price) && price > 0)) {
        throw new UseCaseError("ATHLETE_PRICE_INVALID");
      }
      await allowed(ports.athletes.setPrice(input.athleteId, price));
    },
  };
}

/** The admin sets how fit an athlete is (#1028). */
export function setAthleteManagerProfile(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string; condition: string }) {
      const condition = ATHLETE_CONDITIONS.find((c) => c === input.condition);
      if (!condition) throw new UseCaseError("ATHLETE_PROFILE_INVALID");
      await allowed(ports.athletes.setManagerProfile(input.athleteId, { condition }));
    },
  };
}

/** The athletes the script could not link alone, by name. */
export function listAthletesToReview(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(): Promise<WikidataReview[]> {
      return (await ports.athletes.listToReview()).sort((a, b) => a.name.localeCompare(b.name));
    },
  };
}

/** The admin links an athlete to the Wikidata item they chose. */
export function linkAthleteToWikidata(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string; wikidataId: string }) {
      if (!WIKIDATA_ITEM.test(input.wikidataId)) throw new UseCaseError("ATHLETE_INVALID");
      const result = await ports.athletes.linkWikidata(input.athleteId, input.wikidataId);
      if (result === "taken") throw new UseCaseError("ATHLETE_WIKIDATA_TAKEN");
      if (result === "not_admin") throw new UseCaseError("NOT_ADMIN");
    },
  };
}

/** The admin undoes the link of an athlete. */
export function unlinkAthleteFromWikidata(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string }) {
      await allowed(ports.athletes.unlinkWikidata(input.athleteId));
    },
  };
}

/** The admin says an athlete has no item on Wikidata. */
export function markAthleteAbsentFromWikidata(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string }) {
      await allowed(ports.athletes.markAbsentFromWikidata(input.athleteId));
    },
  };
}

/** The athletes the World Athletics run could not link alone, by name (#1392). */
export function listAthletesToReviewOnWorldAthletics(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(): Promise<WorldAthleticsReview[]> {
      return (await ports.athletes.listWorldAthleticsToReview()).sort((a, b) =>
        a.name.localeCompare(b.name),
      );
    },
  };
}

/** The admin links an athlete to the World Athletics page they chose or typed (number or address). */
export function linkAthleteToWorldAthletics(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string; worldAthleticsId: string }) {
      const id = worldAthleticsIdOf(input.worldAthleticsId);
      if (!id) throw new UseCaseError("ATHLETE_WORLD_ATHLETICS_ID_INVALID");
      const result = await ports.athletes.linkWorldAthletics(input.athleteId, id);
      if (result === "taken") throw new UseCaseError("ATHLETE_WORLD_ATHLETICS_TAKEN");
      if (result === "not_admin") throw new UseCaseError("NOT_ADMIN");
    },
  };
}

/** The admin undoes the World Athletics link of an athlete. */
export function unlinkAthleteFromWorldAthletics(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string }) {
      await allowed(ports.athletes.unlinkWorldAthletics(input.athleteId));
    },
  };
}

/** The admin says an athlete has no page on World Athletics. */
export function markAthleteAbsentFromWorldAthletics(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string }) {
      await allowed(ports.athletes.markAbsentFromWorldAthletics(input.athleteId));
    },
  };
}

/** The admin removes a spelling linked to the wrong athlete (#3344). */
export function removeAthleteVariant(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string; name: string }) {
      await allowed(ports.athletes.removeVariant(input.athleteId, input.name));
    },
  };
}

/** The gaps of an athlete, by discipline then PB before SB (#1319). */
export function listRecordGaps(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string }): Promise<RecordGap[]> {
      return (await ports.athletes.recordGaps(input.athleteId)).sort(
        (a, b) =>
          a.discipline.localeCompare(b.discipline) ||
          (a.kind === b.kind ? 0 : a.kind === "pr" ? -1 : 1),
      );
    },
  };
}

/**
 * The admin settles a gap between a manual record and a source (#1319): keep the manual value,
 * take the value read, or undo the choice (« Annuler »).
 */
export function settleRecordGap(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: {
      athleteId: string;
      discipline: string;
      kind: string;
      choice: string;
    }): Promise<void> {
      const choice = RECORD_GAP_CHOICES.find((c) => c === input.choice);
      if (!choice || !input.discipline || (input.kind !== "pr" && input.kind !== "sb")) {
        throw new UseCaseError("RECORD_GAP_NOT_FOUND");
      }
      const result = await ports.athletes.settleRecordGap(
        input.athleteId,
        { discipline: input.discipline, kind: input.kind },
        choice,
      );
      if (result === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (result === "unknown") throw new UseCaseError("RECORD_GAP_NOT_FOUND");
    },
  };
}
