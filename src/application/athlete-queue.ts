import type { AthleteListItem, AthleteSummary } from "./edit-athlete";
import type {
  AthleteAdminRepository,
  AthleteDuplicate,
  OpenRecordGap,
  WikidataReview,
} from "./edit-athlete";
import { proposeDeducedDisciplines } from "./athlete-quality";

type Ports = {
  athletes: AthleteAdminRepository;
  disciplines: { list(): Promise<{ name: string }[]> };
};

/**
 * One card of the work queue (#1923). The order of the kinds is the order of the queue: what
 * blocks the game first (to link, no discipline, duplicates), then the prices, then the records.
 */
export type QueueCard =
  | { kind: "to_link"; key: string; athlete: AthleteSummary; review: WikidataReview }
  | { kind: "no_discipline"; key: string; athlete: AthleteSummary; deduced: string[] }
  | { kind: "duplicate"; key: string; duplicate: AthleteDuplicate }
  | { kind: "no_price"; key: string; athlete: AthleteSummary }
  | { kind: "record_gap"; key: string; gap: OpenRecordGap }
  | { kind: "no_record"; key: string; athlete: AthleteSummary };

export type AthleteQueue = {
  /** The card to treat now; null when the queue is empty. */
  card: QueueCard | null;
  /** Cards left, the one shown included: the same counters as the « Qualité des données » chips. */
  remaining: number;
  /** True when every card left was passed: the one shown comes back from the end of the queue. */
  onlyPassed: boolean;
};

/** Most cards passed that the page remembers (they live in the address). */
export const MAX_PASSED = 40;

/** The cards passed, read from the address: bounded, so that a crafted one costs nothing. */
export function parsePassed(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((k) => k.slice(0, 200))
    .filter(Boolean)
    .slice(0, MAX_PASSED);
}

const summary = (a: AthleteListItem): AthleteSummary => ({
  athleteId: a.athleteId,
  slug: a.slug,
  name: a.name,
  countryCode: a.countryCode,
  gender: a.gender,
});

/**
 * The card to treat now (#1923). The queue is worked out in the database (counters, athletes
 * behind each one, candidates, gaps): only the first cards of each kind are read, as many as the
 * cards passed plus one. A passed card goes behind the others, in the order it was passed.
 */
export function readAthleteQueue(ports: Ports) {
  return {
    async execute(input: { passed: string[]; focus?: string }): Promise<AthleteQueue> {
      const passed = input.passed.slice(0, MAX_PASSED);
      const limit = passed.length + 1;
      // « ?athlete=<slug> » opens the queue on that athlete's price card, if it is still to do.
      const focused = input.focus ? await ports.athletes.find(input.focus.slice(0, 200)) : null;
      const focusCard: QueueCard[] =
        focused && focused.managerPrice === null && focused.disciplines.length > 0
          ? [{ kind: "no_price", key: `no_price:${focused.athleteId}`, athlete: focused }]
          : [];
      const [counts, review, duplicate, gaps, deduced, noDiscipline, noPrice, noRecord] =
        await Promise.all([
          ports.athletes.qualityCounts(),
          ports.athletes.listToReview(),
          ports.athletes.nextDuplicate(),
          ports.athletes.openRecordGaps(),
          proposeDeducedDisciplines(ports).execute(),
          ports.athletes.searchByQuality("no_discipline", limit),
          ports.athletes.searchByQuality("no_price", limit),
          ports.athletes.searchByQuality("no_record", limit),
        ]);

      const cards: QueueCard[] = [
        ...[...review]
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(0, limit)
          .map((r): QueueCard => ({
            kind: "to_link",
            key: `to_link:${r.athleteId}`,
            athlete: r,
            review: r,
          })),
        ...noDiscipline.items.map((a): QueueCard => ({
          kind: "no_discipline",
          key: `no_discipline:${a.athleteId}`,
          athlete: summary(a),
          deduced: deduced.filter((p) => p.athleteId === a.athleteId).map((p) => p.discipline),
        })),
        ...(duplicate
          ? [
              {
                kind: "duplicate",
                key: `duplicate:${duplicate.a.athleteId}_${duplicate.b.athleteId}`,
                duplicate,
              } satisfies QueueCard,
            ]
          : []),
        ...noPrice.items.map((a): QueueCard => ({
          kind: "no_price",
          key: `no_price:${a.athleteId}`,
          athlete: summary(a),
        })),
        ...gaps.slice(0, limit).map((gap): QueueCard => ({
          kind: "record_gap",
          key: `record_gap:${gap.athleteId}:${encodeURIComponent(gap.discipline)}:${gap.kind}`,
          gap,
        })),
        ...noRecord.items.map((a): QueueCard => ({
          kind: "no_record",
          key: `no_record:${a.athleteId}`,
          athlete: summary(a),
        })),
      ];

      const fresh = [
        ...focusCard,
        ...cards.filter((c) => !passed.includes(c.key) && c.key !== focusCard[0]?.key),
      ];
      const behind = passed.flatMap((key) => cards.filter((c) => c.key === key));
      const remaining =
        counts.to_link +
        counts.no_discipline +
        counts.duplicates +
        counts.no_price +
        counts.no_record +
        gaps.length;
      return {
        card: fresh[0] ?? behind[0] ?? null,
        remaining,
        onlyPassed: fresh.length === 0 && behind.length > 0,
      };
    },
  };
}
