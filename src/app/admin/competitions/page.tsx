import Link from "next/link";

import type { CompetitionSummary } from "@/application/create-competition";
import { UseCaseError } from "@/application/errors";
import { listCompetitions } from "@/application/list-competitions";
import { ErrorNotice } from "@/components/error-notice";
import { VenueChip } from "@/components/events/venue-chip";
import { CompetitionChips } from "@/components/events/competition-chips";
import { daysBetween, daysUntil, featuredCompetition, SCOPES } from "@/domain/competition";
import { searchCompetitions } from "@/domain/competition-search";
import {
  COMPETITION_STATUSES,
  type CompetitionFilter,
  competitionLevels,
  competitionStatus,
  filterCompetitions,
  isFiltered,
  parseCompetitionFilter,
} from "@/domain/competition-filter";
import { listCompetitionsReadiness } from "@/application/competition-readiness";
import {
  createSupabaseCompetitionAdminRepository,
  createSupabaseFrenchTrackRepository,
  createSupabaseReadinessReader,
} from "@/infra";

import { currentDay, loadSeasonCutover, SCOPE_CHIP } from "../../competition";
import { messages } from "../../messages.fr";
import { adminOnly } from "../guard";
import { setFeaturedCompetitionAction } from "./actions";
import { AdminShell } from "./admin-shell";
import { singleParams } from "@/app/search-params";

const t = messages.adminCompetitions;

/** What the card says of the day: draft, under way (day n), tonight, J-n, or over. */
function stateOf(c: CompetitionSummary, today: string) {
  if (c.events === 0) return t.state.draft;
  const status = competitionStatus(c, today);
  if (status === "live") return t.state.live(daysBetween(c.startsOn, today) + 1);
  if (status === "past") return t.state.past;
  const days = daysUntil(c.startsOn, today);
  return days === 0 ? t.state.tonight : t.state.soon(days);
}

function CompetitionCard({
  c,
  featured,
  readiness,
  today,
}: {
  c: CompetitionSummary;
  featured: boolean;
  readiness: number | null;
  today: string;
}) {
  return (
    <article
      className={`flex flex-col gap-2.5 rounded-card bg-card p-3.5 ${
        c.draft
          ? "border-2 border-dashed border-gold-ink/60"
          : featured
            ? "border-2 border-brand"
            : "border border-border"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${SCOPE_CHIP[c.scope]}`}>
            {t.scope[c.scope]}
          </span>
          <VenueChip venue={c.venue} />
          {c.draft && (
            <span className="rounded-full bg-gold-soft px-2.5 py-0.5 text-xs font-bold text-gold-ink">
              {messages.adminCompetitions.draft.chip}
            </span>
          )}
        </span>
        {featured ? (
          <form action={setFeaturedCompetitionAction} className="flex items-center gap-2">
            <span className="text-xs font-bold text-success-text">{t.featured}</span>
            {c.featured && (
              <button
                type="submit"
                className="min-h-11 px-1 text-xs font-semibold text-primary-ink"
              >
                {t.releaseFeatured}
              </button>
            )}
          </form>
        ) : c.draft ? null : (
          <form action={setFeaturedCompetitionAction}>
            <input type="hidden" name="slug" value={c.slug} />
            <button
              type="submit"
              className="min-h-11 rounded-full border-2 border-border px-3 text-xs font-semibold"
            >
              {t.makeFeatured}
            </button>
          </form>
        )}
      </div>
      <Link href={`/admin/competitions/${c.slug}`} className="flex flex-col gap-2.5">
        <span className="font-display text-xl font-extrabold">{c.name}</span>
        <span className="text-sm text-muted-foreground">
          {[c.level && t.level(c.level), c.city, messages.competition.dates(c.startsOn, c.endsOn)]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <span className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold">{stateOf(c, today)}</span>
          <span className="text-muted-foreground">{t.counts(c.events, c.entered)}</span>
        </span>
        {readiness !== null && (
          <span className="flex flex-col gap-1" title={t.readyHint}>
            <span className="text-xs font-semibold">{t.ready(readiness)}</span>
            <span className="h-2 overflow-hidden rounded-full bg-muted">
              <span
                className={`block h-full rounded-full ${readiness === 100 ? "bg-success" : readiness < 50 ? "bg-gold-ink" : "bg-brand"}`}
                style={{ width: `${readiness}%` }}
              />
            </span>
          </span>
        )}
      </Link>
    </article>
  );
}

/** A finished competition, one compact line. */
function PastRow({ c }: { c: CompetitionSummary }) {
  return (
    <Link
      href={`/admin/competitions/${c.slug}`}
      className="flex min-h-11 items-center justify-between gap-2 rounded-card border border-border bg-card px-3.5 py-2 text-sm"
    >
      <span className="truncate font-semibold">{c.name}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {messages.competition.dates(c.startsOn, c.endsOn)}
      </span>
    </Link>
  );
}

const text = messages.adminCompetitions.filters;
const PATH = "/admin/competitions";

type Params = { portee?: string; lieu?: string; niveau?: string; statut?: string; q?: string };

/** The address of the list with this search and these filters, the ones left to « all » out of it. */
function filterHref(filter: CompetitionFilter, query: string) {
  const params = new URLSearchParams({
    ...(query && { q: query }),
    ...(filter.scope && { portee: filter.scope }),
    ...(filter.venue && { lieu: filter.venue }),
    ...(filter.level && { niveau: filter.level }),
    ...(filter.status && { statut: filter.status }),
  }).toString();
  return `${PATH}${params && `?${params}`}`;
}

/**
 * The back-office competitions (#647, #1304): a search and a « Filtres » sheet (scope, venue,
 * level, status; one value each, kept in the address), the active ones as removable chips; cards
 * with their state and how ready they are; the finished ones as a compact list.
 */
export default async function AdminCompetitionsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const { client } = await adminOnly();
  const search = singleParams(await searchParams);
  const today = currentDay();
  const query = (search.q ?? "").slice(0, 80).trim();
  let lists;
  let readiness = new Map<string, number | null>();
  try {
    lists = await listCompetitions({
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({ today });
    try {
      readiness = await listCompetitionsReadiness({
        readiness: createSupabaseReadinessReader(client),
        frenchTrack: createSupabaseFrenchTrackRepository(client),
      }).execute({
        competitions: lists.coming,
        cutover: await loadSeasonCutover(),
      });
    } catch (error) {
      // The bars are a help: the list still shows without them.
      if (!(error instanceof UseCaseError)) throw error;
    }
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    lists = "error" as const;
  }
  const all = lists === "error" ? [] : [...lists.coming, ...lists.past];
  // The one players see on the home page: a draft is not shown to them (#1305).
  const featured =
    lists === "error"
      ? null
      : featuredCompetition(
          all.filter((c) => !c.draft),
          today,
        )?.slug;
  const levels = competitionLevels(all);
  const filter = parseCompetitionFilter(search, levels);
  const active = Object.values(filter).filter((value) => value !== null).length;
  const filtered = isFiltered(filter) || query !== "";
  const narrow = <T extends CompetitionSummary>(list: T[]) =>
    searchCompetitions(filterCompetitions(list, filter, today), query, "all");
  const shown =
    lists === "error" ? null : { coming: narrow(lists.coming), past: narrow(lists.past) };
  const count = shown ? shown.coming.length + shown.past.length : 0;

  /** One row of chips: « all » then each value, the active one marked. */
  const row = <K extends keyof CompetitionFilter>(
    key: K,
    label: string,
    allName: string,
    values: { value: NonNullable<CompetitionFilter[K]>; name: string }[],
  ) => (
    <CompetitionChips
      label={label}
      chips={[
        {
          key: "all",
          name: allName,
          active: filter[key] === null,
          href: filterHref({ ...filter, [key]: null }, query),
        },
        ...values.map(({ value, name }) => ({
          key: value,
          name,
          active: filter[key] === value,
          href: filterHref({ ...filter, [key]: value }, query),
        })),
      ]}
    />
  );

  /** The active filters, each a chip that removes itself. */
  const chosen: { key: keyof CompetitionFilter; name: string }[] = [];
  if (filter.scope) chosen.push({ key: "scope", name: text.scopes[filter.scope] });
  if (filter.venue) chosen.push({ key: "venue", name: text.venues[filter.venue] });
  if (filter.level) chosen.push({ key: "level", name: t.level(filter.level) });
  if (filter.status) chosen.push({ key: "status", name: text.statuses[filter.status] });

  return (
    <AdminShell title={t.title} section="competitions">
      <Link
        href="/admin/competitions/nouvelle"
        className="flex min-h-12 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
      >
        {t.createShort}
      </Link>
      {shown === null ? (
        <ErrorNotice retryHref={PATH} message={messages.errors.COMPETITIONS_UNAVAILABLE} />
      ) : (
        <>
          <form action={PATH} className="flex gap-2">
            {(
              [
                ["portee", filter.scope],
                ["lieu", filter.venue],
                ["niveau", filter.level],
                ["statut", filter.status],
              ] as const
            ).map(([name, value]) =>
              value ? <input key={name} type="hidden" name={name} value={value} /> : null,
            )}
            <input
              type="search"
              name="q"
              defaultValue={query}
              maxLength={80}
              placeholder={t.search}
              aria-label={t.search}
              className="min-h-11 min-w-0 flex-1 rounded-full border-2 border-border bg-card px-4 text-base"
            />
            <button
              type="submit"
              className="min-h-11 rounded-full border-2 border-border bg-card px-4 text-sm font-semibold"
            >
              {t.searchSubmit}
            </button>
          </form>
          <details className="rounded-card border border-border bg-card">
            <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold">
              {t.filtersButton(active)}
            </summary>
            <div className="flex flex-col gap-2 border-t border-border p-3">
              {row(
                "scope",
                text.scope,
                text.allFeminine,
                SCOPES.map((value) => ({ value, name: text.scopes[value] })),
              )}
              {row(
                "venue",
                text.venue,
                text.allFeminine,
                (["indoor", "outdoor"] as const).map((value) => ({
                  value,
                  name: text.venues[value],
                })),
              )}
              {levels.length > 0 &&
                row(
                  "level",
                  text.level,
                  text.allMasculine,
                  levels.map((value) => ({ value, name: t.level(value) })),
                )}
              {row(
                "status",
                text.status,
                text.allFeminine,
                COMPETITION_STATUSES.map((value) => ({ value, name: text.statuses[value] })),
              )}
            </div>
          </details>
          {chosen.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {chosen.map(({ key, name }) => (
                <li key={key}>
                  <Link
                    href={filterHref({ ...filter, [key]: null }, query)}
                    aria-label={t.removeFilter(name)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand-soft px-3 text-sm font-semibold text-brand-ink"
                  >
                    {name} <span aria-hidden="true">×</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-between gap-2 text-sm font-semibold">
            <p role="status" className="text-muted-foreground">
              {text.count(count)}
            </p>
            {filtered && (
              <Link href={PATH} className="inline-flex min-h-11 items-center text-primary-ink">
                {text.reset}
              </Link>
            )}
          </div>
          {filtered && count === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-card border border-border bg-muted p-5 text-center">
              <p className="text-sm font-semibold">{text.empty}</p>
              <Link
                href={PATH}
                className="inline-flex min-h-11 items-center rounded-full border-2 border-border bg-card px-4 text-sm font-semibold"
              >
                {text.reset}
              </Link>
            </div>
          ) : (
            (["coming", "past"] as const)
              // A filter hides the list it leaves empty.
              .filter((key) => !filtered || shown[key].length > 0)
              .map((key) => (
                <section
                  key={key}
                  aria-labelledby={`list-${key}`}
                  className="flex flex-col gap-2.5"
                >
                  <h2
                    id={`list-${key}`}
                    className="border-b border-border pb-1 text-sm font-boldr text-muted-foreground"
                  >
                    {t.list[key]}
                  </h2>
                  {shown[key].length === 0 ? (
                    <p className="rounded-card bg-muted p-4 text-sm">{t.none}</p>
                  ) : key === "past" ? (
                    shown.past.map((c) => <PastRow key={c.slug} c={c} />)
                  ) : (
                    shown.coming.map((c) => (
                      <CompetitionCard
                        key={c.slug}
                        c={c}
                        featured={c.slug === featured}
                        readiness={readiness.get(c.slug) ?? null}
                        today={today}
                      />
                    ))
                  )}
                </section>
              ))
          )}
        </>
      )}
    </AdminShell>
  );
}
