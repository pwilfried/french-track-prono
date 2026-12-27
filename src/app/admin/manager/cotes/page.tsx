import Link from "next/link";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import {
  listManagerPrices,
  pricesInView,
  type ManagerPriceRow,
  type PriceView,
} from "@/application/list-athletes";
import { getManagerRules } from "@/application/manager-rules";
import { ErrorNotice } from "@/components/error-notice";
import type { ManagerPricing } from "@/domain/manager-price";
import {
  createSupabaseAthleteAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseManagerRuleRepository,
} from "@/infra";
import { cn } from "@/lib/utils";

import { currentDay } from "../../../competition";
import { messages } from "../../../messages.fr";
import { adminOnly } from "../../guard";
import { ManagerShell } from "../manager-tabs";
import { ApplyPrices } from "./apply-prices";

/** Athletes listed at once; « Voir … de plus » shows the next ones. */
const PAGE = 50;

/** The lists of the screen, with their name in the address (`?vue=`). */
const VIEWS = {
  all: "toutes",
  changing: "changent",
  frozen: "figees",
  missing: "sans",
  ineligible: "sans-course",
} as const satisfies Record<PriceView, string>;
const VIEW_KEYS = Object.keys(VIEWS) as PriceView[];

const href = (view: PriceView, shown = PAGE) =>
  `/admin/manager/cotes?vue=${VIEWS[view]}${shown > PAGE ? `&n=${shown}` : ""}`;

/**
 * Manager › Cotes (#1265): the curve that prices the athletes, then each athlete's current and
 * suggested price with the detail (level, participation); the admin applies them all at once. An
 * athlete without a big race has no suggested price: « Filtres » shows them apart (#2520).
 */
export default async function ManagerPricesPage({
  searchParams,
}: {
  searchParams: Promise<{ vue?: string; n?: string }>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const view = VIEW_KEYS.find((v) => VIEWS[v] === search.vue) ?? "all";
  const shown = /^\d{1,5}$/.test(search.n ?? "") ? Math.max(PAGE, Number(search.n)) : PAGE;
  const t = messages.adminManagerPrices;

  let loaded;
  try {
    const [disciplines, rules] = await Promise.all([
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
      getManagerRules({ rules: createSupabaseManagerRuleRepository(client) }).execute(),
    ]);
    const pricing = rules.rules.pricing;
    const rows = await listManagerPrices({
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ disciplines, pricing, today: currentDay() });
    loaded = { pricing, rows };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    loaded = null;
  }

  return (
    <ManagerShell current="prices">
      <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      {loaded === null ? (
        <ErrorNotice
          retryHref="/admin/manager/cotes"
          message={messages.errors.ATHLETES_UNAVAILABLE}
        />
      ) : (
        <Prices {...loaded} view={view} shown={shown} />
      )}
    </ManagerShell>
  );
}

function Prices({
  pricing,
  rows,
  view,
  shown,
}: {
  pricing: ManagerPricing;
  rows: ManagerPriceRow[];
  view: PriceView;
  shown: number;
}) {
  const t = messages.adminManagerPrices;
  const count = (v: PriceView) => pricesInView(rows, v).length;
  const listed = pricesInView(rows, view);

  return (
    <>
      <section
        aria-labelledby="manager-curve"
        className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="manager-curve" className="font-bold">
            {t.curve}
          </h3>
          <Link
            href="/admin/manager"
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            {t.editRules}
          </Link>
        </div>
        <dl className="grid grid-cols-3 gap-2">
          {[
            [t.curveA, String(pricing.curve.a).replace(".", ",")],
            [t.curveB, String(pricing.curve.b).replace(".", ",")],
            [t.curveCap, t.credits(pricing.curve.cap)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-mono text-xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">{t.seasons}</p>
      </section>

      <details className="rounded-card border border-border bg-card">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold">
          {t.filters(t[view], listed.length)}
        </summary>
        <nav aria-label={t.views} className="border-t border-border p-3">
          <ul className="flex flex-wrap gap-2">
            {VIEW_KEYS.map((v) => (
              <li key={v}>
                <Link
                  href={href(v)}
                  aria-current={v === view ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border-2 px-4 text-sm font-semibold",
                    v === view
                      ? "border-brand bg-brand text-brand-foreground"
                      : "border-border text-foreground",
                  )}
                >
                  {t.filterChoice(t[v], count(v))}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </details>
      {view === "ineligible" && <p className="text-sm text-muted-foreground">{t.ineligibleHint}</p>}

      {listed.length === 0 ? (
        <p className="rounded-card border border-border bg-card p-3.5 text-sm text-muted-foreground">
          {t.empty}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
          {listed.slice(0, shown).map((row) => (
            <PriceRow key={row.athleteId} row={row} />
          ))}
        </ul>
      )}
      {listed.length > shown && (
        <Link
          href={href(view, shown + PAGE)}
          className="inline-flex min-h-11 items-center justify-center rounded-full border-2 border-border px-4 font-bold"
        >
          {t.more(Math.min(PAGE, listed.length - shown))}
        </Link>
      )}

      <ApplyPrices count={count("changing")} frozen={count("frozen")} />
    </>
  );
}

function PriceRow({ row }: { row: ManagerPriceRow }) {
  const t = messages.adminManagerPrices;
  const suggested = row.suggestion?.price ?? null;
  const gap = suggested !== null && row.current !== null ? suggested - row.current : 0;
  const note = !row.eligible
    ? t.ineligibleNote
    : row.frozen
      ? t.keptNote
      : suggested === null
        ? t.missingNote
        : null;
  const sub = [row.discipline && `${row.discipline} ${row.gender}`, note]
    .filter(Boolean)
    .join(", ");
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3.5 py-3">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{row.name}</span>
            {sub && <span className="block text-sm text-muted-foreground">{sub}</span>}
          </span>
          <span className="flex shrink-0 flex-col items-end">
            <span className="text-xs text-muted-foreground">{t.current}</span>
            <span className="font-mono text-lg font-bold tabular-nums text-muted-foreground">
              {row.current ?? t.none}
            </span>
          </span>
          <span className="flex w-20 shrink-0 flex-col items-end">
            <span className="text-xs text-muted-foreground">{t.suggested}</span>
            <span className="font-mono text-lg font-bold tabular-nums">
              {suggested ?? t.none}
              {gap !== 0 && (
                <span
                  className={cn("ml-1 text-sm", gap > 0 ? "text-success-text" : "text-accent-text")}
                >
                  {t.gap(gap)}
                </span>
              )}
            </span>
          </span>
        </summary>
        <div className="flex flex-col gap-2 px-3.5 pb-3.5">
          {row.suggestion && (
            <dl className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-muted px-3 py-2">
                <dt className="text-sm text-muted-foreground">{t.level}</dt>
                <dd className="font-bold">{t.levelValue(Math.round(row.suggestion.points))}</dd>
              </div>
              <div className="rounded-xl bg-muted px-3 py-2">
                <dt className="text-sm text-muted-foreground">{t.participation}</dt>
                <dd className="font-bold">
                  {t.participationValue(
                    row.suggestion.participation.rate === null
                      ? null
                      : Math.round(row.suggestion.participation.rate * 100),
                    Math.round(row.suggestion.participation.factor * 100) / 100,
                  )}
                </dd>
              </div>
            </dl>
          )}
          <Link
            href={`/admin/athletes/${row.slug}`}
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            {t.openFile}
          </Link>
        </div>
      </details>
    </li>
  );
}
