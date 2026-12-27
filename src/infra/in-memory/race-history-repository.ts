import type {
  AthleteRef,
  AthleteToCreate,
  RaceHistoryRepository,
  RaceMeetingSave,
  RaceMeetingSummary,
  RecordProposal,
} from "@/application/race-history";
import type {
  CatalogueAthlete,
  CountedLevel,
  RaceCountRow,
  RaceLevel,
} from "@/domain/race-history";
import { DEFAULT_CUTOVER, seasonOf } from "@/domain/season";

import { isValidNewAthlete, MAX_NEW_ATHLETES, nameKey } from "./new-athlete";

export type RaceHistoryFixture = {
  admins?: string[];
  athletes?: CatalogueAthlete[];
  /** Competitions of the game: their level, last day and the athletes entered. */
  competitions?: {
    competitionId: string;
    /** The competitionId when left out. */
    slug?: string;
    level: RaceLevel;
    /** The last day when left out. */
    startsOn?: string;
    endsOn: string;
    athleteIds: string[];
  }[];
  /** Known disciplines: a proposal in another one is skipped, as in the database. */
  disciplines?: string[];
  /** Today, YYYY-MM-DD (Paris): the competitions of the game count for its season only. */
  today?: string;
};

/**
 * Test double of the RaceHistoryRepository port, with the rules of the database
 * (20261218190000_athlete_race_counts.sql, 20261223030000_admin_import_race_meeting.sql: a save
 * creates its athletes and variants with the meeting, or nothing): only an admin writes, results replace a start list of
 * the same meeting (same name, any case, same day) but not the other way round, a meeting counts
 * once per athlete, a competition of the game imported as a meeting too (same level, held on one of
 * its days) is that one race (20261226122640), unknown athletes are skipped, a correction is kept apart.
 */
export function createInMemoryRaceHistoryStore(fixture: RaceHistoryFixture = {}) {
  const athletes = [...(fixture.athletes ?? [])];
  const competitions = structuredClone(fixture.competitions ?? []);
  const disciplines = new Set(fixture.disciplines ?? ["100 m", "200 m", "400 m"]);
  const today = fixture.today ?? "2027-03-01";
  const meetings = new Map<
    string,
    RaceMeetingSummary & { entries: { athleteId: string; event: string }[] }
  >();
  const variants: { athleteId: string; name: string }[] = [];
  const adjustments = new Map<string, number>();
  const proposals = new Map<string, RecordProposal & { athleteId: string; meetingId: string }>();
  /** The athletes the last import of a meeting created, until it is undone (#2055). */
  const created = new Map<string, string[]>();
  let next = 1;

  const counted = (athleteId: string): RaceCountRow[] => {
    const rows = new Map<string, RaceCountRow>();
    const row = (season: number, level: CountedLevel) => {
      const key = `${season}|${level}`;
      if (!rows.has(key)) rows.set(key, { season, level, history: 0, game: 0, adjustment: 0 });
      return rows.get(key)!;
    };
    for (const m of meetings.values()) {
      if (m.level === "other" || !m.entries.some((e) => e.athleteId === athleteId)) continue;
      row(seasonOf(m.heldOn, DEFAULT_CUTOVER), m.level).history += 1;
    }
    const current = seasonOf(today, DEFAULT_CUTOVER);
    for (const c of competitions) {
      const season = seasonOf(c.endsOn, DEFAULT_CUTOVER);
      if (c.level === "other" || season !== current || !c.athleteIds.includes(athleteId)) continue;
      const imported = [...meetings.values()].some(
        (m) =>
          m.level === c.level &&
          m.heldOn >= (c.startsOn ?? c.endsOn) &&
          m.heldOn <= c.endsOn &&
          m.entries.some((e) => e.athleteId === athleteId),
      );
      if (imported) continue;
      row(season, c.level).game += 1;
    }
    for (const [key, delta] of adjustments) {
      const [id, season, level] = key.split("|");
      if (id === athleteId) row(Number(season), level as CountedLevel).adjustment = delta;
    }
    return [...rows.values()];
  };

  /** The athletes to create, checked as admin_create_athletes does; none written yet. */
  const stageAthletes = (
    list: AthleteToCreate[],
  ): { athletes: CatalogueAthlete[]; ids: Map<number, string> } | "invalid" | "duplicate" => {
    const staged: CatalogueAthlete[] = [];
    const ids = new Map<number, string>();
    if (list.length > MAX_NEW_ATHLETES) return "invalid";
    for (const a of list) {
      if (!isValidNewAthlete(a)) return "invalid";
      const twin = [...athletes, ...staged].some(
        (o) =>
          nameKey(o.name) === nameKey(a.name) &&
          (!o.birthDate || !a.birthDate || o.birthDate === a.birthDate),
      );
      if (twin) return "duplicate";
      let slug = a.slug;
      for (let n = 2; [...athletes, ...staged].some((o) => o.slug === slug); n++) {
        slug = `${a.slug}-${n}`;
      }
      const athleteId = `athlete-new-${athletes.length + staged.length + 1}`;
      staged.push({
        athleteId,
        slug,
        name: a.name,
        countryCode: a.countryCode,
        birthDate: a.birthDate,
      });
      ids.set(a.index, athleteId);
    }
    return { athletes: staged, ids };
  };

  /** The variants to keep, checked as admin_add_athlete_name_variants does. */
  const stageVariants = (
    list: { athleteId: string; name: string }[],
    created: CatalogueAthlete[],
  ): { athleteId: string; name: string }[] | "invalid" => {
    if (list.length > 100) return "invalid";
    const staged = list.map((v) => ({
      athleteId: v.athleteId,
      name: v.name.trim().replace(/\s+/g, " "),
    }));
    const valid = staged.every(
      (v) =>
        v.name.length >= 2 &&
        v.name.length <= 120 &&
        [...athletes, ...created].some((a) => a.athleteId === v.athleteId),
    );
    return valid ? staged : "invalid";
  };

  return {
    session(userId: string | null): RaceHistoryRepository {
      const isAdmin = () => userId !== null && (fixture.admins ?? []).includes(userId);
      return {
        async catalogue() {
          const extra = variants.flatMap((v) => {
            const a = athletes.find((o) => o.athleteId === v.athleteId);
            return a ? [{ ...a, name: v.name }] : [];
          });
          return structuredClone([...athletes, ...extra]);
        },
        async saveMeeting(input: RaceMeetingSave) {
          if (!isAdmin()) return "not_admin";
          // Everything is checked and staged first: one refused step keeps nothing (#2075).
          const staged = stageAthletes(input.create ?? []);
          if (typeof staged === "string") return staged;
          const newVariants = stageVariants(input.variants ?? [], staged.athletes);
          if (newVariants === "invalid") return "invalid";
          const same = input.meetingId
            ? meetings.get(input.meetingId)
            : [...meetings.values()].find(
                (m) =>
                  m.name.toLowerCase() === input.name.toLowerCase() && m.heldOn === input.heldOn,
              );
          if (input.meetingId && !same) return "unknown";
          if (same?.kind === "results" && input.kind === "start_list") return "results_kept";

          athletes.push(...staged.athletes);
          for (const v of newVariants) {
            if (!variants.some((o) => o.athleteId === v.athleteId && o.name === v.name)) {
              variants.push(v);
            }
          }
          const idOf = (who: AthleteRef) =>
            "athleteId" in who ? who.athleteId : (staged.ids.get(who.created) ?? "");
          const meetingId = same?.meetingId ?? `meeting-${next++}`;
          const known = new Set(athletes.map((a) => a.athleteId));
          const entries = input.entries
            .map((e) => ({ athleteId: idOf(e), event: e.event }))
            .filter(
              (e, i, all) =>
                known.has(e.athleteId) &&
                all.findIndex((o) => o.athleteId === e.athleteId && o.event === e.event) === i,
            );
          meetings.set(meetingId, {
            meetingId,
            name: input.name,
            heldOn: input.heldOn,
            level: input.level,
            kind: input.kind,
            entries,
          });
          for (const [key, p] of proposals) if (p.meetingId === meetingId) proposals.delete(key);
          for (const r of input.records) {
            const athleteId = idOf(r);
            if (!known.has(athleteId) || !disciplines.has(r.discipline)) continue;
            proposals.set(`${athleteId}|${r.discipline}|${r.kind}`, {
              athleteId,
              discipline: r.discipline,
              kind: r.kind,
              mark: r.mark,
              meetingId,
              meetingName: input.name,
            });
          }
          if (staged.athletes.length > 0) {
            created.set(
              meetingId,
              staged.athletes.map((a) => a.athleteId),
            );
          }
          return { meetingId };
        },
        async undoImport(meetingId) {
          if (!isAdmin()) return "not_admin";
          const ids = created.get(meetingId);
          if (!ids) return "unknown";
          created.delete(meetingId);
          const gone = new Set(ids);
          for (let i = athletes.length - 1; i >= 0; i--) {
            if (gone.has(athletes[i]!.athleteId)) athletes.splice(i, 1);
          }
          for (let i = variants.length - 1; i >= 0; i--) {
            if (gone.has(variants[i]!.athleteId)) variants.splice(i, 1);
          }
          for (const m of meetings.values()) {
            m.entries = m.entries.filter((e) => !gone.has(e.athleteId));
          }
          for (const [key, p] of proposals) if (gone.has(p.athleteId)) proposals.delete(key);
          return "saved";
        },
        async listMeetings() {
          if (!isAdmin()) return [];
          return [...meetings.values()].map((m) => ({
            meetingId: m.meetingId,
            name: m.name,
            heldOn: m.heldOn,
            level: m.level,
            kind: m.kind,
          }));
        },
        async findMeeting(meetingId) {
          const meeting = meetings.get(meetingId);
          if (!isAdmin() || !meeting) return null;
          return {
            ...meeting,
            entries: meeting.entries.map((e) => {
              const athlete = athletes.find((a) => a.athleteId === e.athleteId)!;
              return { ...e, slug: athlete.slug, name: athlete.name };
            }),
          };
        },
        async deleteMeeting(meetingId) {
          if (!isAdmin()) return "not_admin";
          if (!meetings.delete(meetingId)) return "unknown";
          for (const [key, p] of proposals) if (p.meetingId === meetingId) proposals.delete(key);
          return "saved";
        },
        async counts(athleteId) {
          return counted(athleteId);
        },
        async setCount(athleteId, season, level, count) {
          if (!isAdmin()) return "not_admin";
          const row = counted(athleteId).find((r) => r.season === season && r.level === level);
          const delta = count - (row ? row.history + row.game : 0);
          const key = `${athleteId}|${season}|${level}`;
          if (delta === 0) adjustments.delete(key);
          else adjustments.set(key, delta);
          return "saved";
        },
        async proposals(athleteId) {
          if (!isAdmin()) return [];
          return [...proposals.values()]
            .filter((p) => p.athleteId === athleteId)
            .map(({ discipline, kind, mark, meetingName }) => ({
              discipline,
              kind,
              mark,
              meetingName,
            }));
        },
        async dismissProposal(athleteId, discipline, kind) {
          if (!isAdmin()) return "not_admin";
          proposals.delete(`${athleteId}|${discipline}|${kind}`);
          return "saved";
        },
        async competitionLevel(slug) {
          const competition = competitions.find((c) => (c.slug ?? c.competitionId) === slug);
          return competition
            ? { competitionId: competition.competitionId, level: competition.level }
            : null;
        },
        async setCompetitionLevel(competitionId, level) {
          if (!isAdmin()) return "not_admin";
          const competition = competitions.find((c) => c.competitionId === competitionId);
          if (!competition) return "unknown";
          competition.level = level;
          return "saved";
        },
      };
    },
  };
}
