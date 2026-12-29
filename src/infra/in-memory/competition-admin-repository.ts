import type {
  CompetitionAdminRepository,
  CompetitionFile,
  EnteredAthlete,
} from "@/application/create-competition";
import type { CompetitionEditRepository } from "@/application/edit-competition";
import { parisToUtc, utcToParis } from "@/domain/competition";
import { nextRounds, type Lap } from "@/domain/rounds";

/** The same Paris time, `days` later (or earlier). */
const shiftDays = (iso: string, days: number) => {
  const local = utcToParis(iso);
  const day = new Date(Date.parse(`${local.slice(0, 10)}T00:00:00Z`) + days * 86_400_000);
  return parisToUtc(`${day.toISOString().slice(0, 10)}${local.slice(10)}`);
};

/** Test double of the CompetitionAdminRepository port: one store, a session per player. */
export function createInMemoryCompetitionAdminStore(athletes: EnteredAthlete[]) {
  const stored: CompetitionFile[] = [];
  const onStartList = new Set<string>();
  const predicted = new Set<string>();
  let forced: string | null = null;
  const resulted = new Set<string>();
  /** The lock time of each event, by slug. */
  const locks = new Map<string, string>();
  /** The events whose lock was typed once its time was over (#2565). */
  const typedLate = new Set<string>();
  const withResults = (c: CompetitionFile) =>
    c.eventList.filter((e) => resulted.has(e.slug)).length;
  const setLock = (eventSlug: string, lockAt: string) => {
    if (locks.get(eventSlug) === lockAt) return;
    locks.set(eventSlug, lockAt);
    if (Date.parse(lockAt) < Date.now()) typedLate.add(eventSlug);
    else typedLate.delete(eventSlug);
  };
  /**
   * Before its events change: the first lock typed in time of a published competition stays once
   * passed (#2548, #2565), even while an older one, typed late, is still in place (#2604).
   */
  const keepFirstLock = (c: CompetitionFile) => {
    const first = c.eventList
      .filter((e) => !typedLate.has(e.slug))
      .map((e) => locks.get(e.slug)!)
      .sort()[0];
    if (!c.draft && first && Date.parse(first) <= Date.now()) c.firstLockAt ??= first;
  };
  /** The round each event leads to, by slug. */
  const parents = new Map<string, string>();
  const lapsOf = (c: CompetitionFile) =>
    c.eventList.map((e): Lap & { slug: string; startsAt: string } => ({
      ...e,
      id: e.slug,
      competitionId: c.slug,
      parentId: parents.get(e.slug) ?? null,
    }));
  /** As `private.link_rounds`: the only next round is chosen by itself, a second one undoes it. */
  const linkRounds = (c: CompetitionFile, added: string[] = []) => {
    const laps = lapsOf(c);
    for (const lap of laps) {
      const open = nextRounds(lap, laps).map((r) => r.id);
      const kept =
        open.includes(lap.parentId ?? "") &&
        (open.filter((id) => !added.includes(id)).length !== 1 || added.includes(lap.id));
      const next = open.length === 1 ? open[0]! : kept ? lap.parentId! : null;
      if (next) parents.set(lap.id, next);
      else parents.delete(lap.id);
    }
  };
  const free = (slug: string, taken: (s: string) => boolean) => {
    let candidate = slug;
    for (let n = 2; taken(candidate); n++) candidate = `${slug}-${n}`;
    return candidate;
  };
  return {
    /** Puts an athlete on a start list of a competition (cannot be withdrawn then). */
    putOnStartList(competition: string, athleteId: string) {
      onStartList.add(`${competition}/${athleteId}`);
    },
    /** The official result of this event is in. */
    enterResult(eventSlug: string) {
      resulted.add(eventSlug);
    },
    /** Someone predicted this event: it cannot be deleted nor change its round. */
    predict(eventSlug: string) {
      predicted.add(eventSlug);
    },
    /** As if the lock of this event, now past, had been typed before its time. */
    typedInTime(eventSlug: string) {
      typedLate.delete(eventSlug);
    },
    session(options: { isAdmin: boolean }): CompetitionAdminRepository & CompetitionEditRepository {
      const find = (slug: string) => stored.find((c) => c.slug === slug);
      /** A player reads only the published competitions (#1305). */
      const visible = (c: CompetitionFile) => options.isAdmin || !c.draft;
      return {
        async list() {
          return stored.filter(visible).map((file) => {
            const { eventList, athletes: entered, ...c } = file;
            return {
              ...c,
              events: eventList.length,
              finals: eventList.filter((e) => e.round === "final").length,
              entered: entered.length,
              withResults: withResults(file),
              featured: forced === file.slug,
              finalEvents: eventList
                .filter((e) => e.round === "final")
                .map((e) => ({ id: e.slug, slug: e.slug, startsAt: e.startsAt })),
            };
          });
        },
        async setFeatured(slug) {
          if (!options.isAdmin) return "not_admin";
          if (slug !== null && (!find(slug) || find(slug)?.draft)) return "unknown";
          forced = slug;
          return "saved";
        },
        async find(slug) {
          const found = find(slug);
          return found && visible(found)
            ? {
                ...structuredClone(found),
                eventList: structuredClone(found.eventList).map((e) => {
                  const laps = lapsOf(found);
                  const lap = laps.find((l) => l.id === e.slug)!;
                  return !lap.parentId && nextRounds(lap, laps).length > 1
                    ? { ...e, nextToChoose: true }
                    : e;
                }),
                events: found.eventList.length,
                finals: found.eventList.filter((e) => e.round === "final").length,
                entered: found.athletes.length,
                withResults: withResults(found),
              }
            : null;
        },
        async create(c) {
          if (!options.isAdmin) return "not_admin";
          const slug = free(c.slug, (s) => !!find(s));
          stored.push({
            ...c,
            slug,
            level: null,
            events: 0,
            finals: 0,
            entered: 0,
            withResults: 0,
            featured: false,
            finalEvents: [],
            firstLockAt: null,
            draft: true,
            eventList: [],
            athletes: [],
          });
          return slug;
        },
        async addEvent(competition, event) {
          if (!options.isAdmin) return "not_admin";
          const found = find(competition);
          if (!found) return "unknown";
          const slug = free(event.slug, (s) =>
            stored.some((c) => c.eventList.some((e) => e.slug === s)),
          );
          keepFirstLock(found);
          found.eventList.push({
            slug,
            discipline: event.discipline,
            gender: event.gender,
            round: event.round,
            startsAt: event.startsAt,
            entries: 0,
            finished: false,
            cancelled: false,
            entrants: [],
          });
          setLock(slug, event.lockAt);
          linkRounds(found, [slug]);
          return slug;
        },
        async setAthlete(competition, athleteId, entered) {
          if (!options.isAdmin) return "not_admin";
          const found = find(competition);
          if (!found) return "saved";
          if (!entered && onStartList.has(`${competition}/${athleteId}`)) return "in_use";
          found.athletes = found.athletes.filter((a) => a.athleteId !== athleteId);
          const athlete = athletes.find((a) => a.athleteId === athleteId);
          if (entered && athlete) found.athletes.push({ ...athlete });
          return "saved";
        },
        async publish(slug) {
          if (!options.isAdmin) return "not_admin";
          const found = find(slug);
          if (!found) return "unknown";
          found.draft = false;
          return "published";
        },
        async update(slug, fields) {
          if (!options.isAdmin) return "not_admin";
          const found = find(slug);
          if (!found) return "unknown";
          Object.assign(found, fields);
          return "saved";
        },
        async remove(slug) {
          if (!options.isAdmin) return "not_admin";
          const found = find(slug);
          if (!found) return "unknown";
          if (found.eventList.some((e) => predicted.has(e.slug))) return "has_predictions";
          stored.splice(stored.indexOf(found), 1);
          return "saved";
        },
        async updateEvent(eventSlug, change) {
          if (!options.isAdmin) return "not_admin";
          const owner = stored.find((c) => c.eventList.some((e) => e.slug === eventSlug));
          const event = owner?.eventList.find((e) => e.slug === eventSlug);
          if (!owner || !event) return "unknown";
          const lock = locks.get(eventSlug);
          const locked = lock !== undefined && Date.parse(lock) <= Date.now();
          const changed =
            change.round !== event.round ||
            Date.parse(change.startsAt) !== Date.parse(event.startsAt) ||
            change.reopen;
          if (locked && changed && !change.reason) return "locked";
          if (change.round !== event.round && predicted.has(eventSlug)) return "has_predictions";
          keepFirstLock(owner);
          const renamed = event.round !== change.round;
          event.round = change.round;
          if (renamed) linkRounds(owner, [eventSlug]);
          event.startsAt = change.startsAt;
          if (!locked || change.reopen) setLock(eventSlug, change.lockAt);
          return "saved";
        },
        async shiftEvents(slug, days) {
          if (!options.isAdmin) return "not_admin";
          const found = find(slug);
          if (!found) return "unknown";
          keepFirstLock(found);
          for (const event of found.eventList) {
            event.startsAt = shiftDays(event.startsAt, days);
            const lock = locks.get(event.slug);
            if (lock) setLock(event.slug, shiftDays(lock, days));
          }
          return "saved";
        },
        async removeEvent(eventSlug) {
          if (!options.isAdmin) return "not_admin";
          const owner = stored.find((c) => c.eventList.some((e) => e.slug === eventSlug));
          if (!owner) return "unknown";
          if (predicted.has(eventSlug)) return "has_predictions";
          keepFirstLock(owner);
          owner.eventList = owner.eventList.filter((e) => e.slug !== eventSlug);
          linkRounds(owner);
          return "saved";
        },
        async nextRounds(eventSlug) {
          const owner = stored.find((c) => c.eventList.some((e) => e.slug === eventSlug));
          if (!owner) return [];
          const laps = lapsOf(owner);
          const event = laps.find((l) => l.id === eventSlug)!;
          return nextRounds(event, laps)
            .sort((a, b) => a.slug.localeCompare(b.slug))
            .map(({ slug, round, startsAt }) => ({
              slug,
              round,
              startsAt,
              chosen: slug === event.parentId,
            }));
        },
        async setNextRound(eventSlug, next) {
          if (!options.isAdmin) return "not_admin";
          if (!(await this.nextRounds(eventSlug)).some((r) => r.slug === next)) return "unknown";
          parents.set(eventSlug, next);
          return "saved";
        },
      };
    },
  };
}
