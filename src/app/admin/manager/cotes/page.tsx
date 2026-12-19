import Link from "next/link";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import {
  changedPrices,
  listManagerPrices,
  type ManagerPriceRow,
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
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { ManagerTabs } from "../manager-tabs";
import { ApplyPrices } from "./apply-prices";

/** Athletes listed at once; « Voir … de plus » shows the next ones. */
const PAGE = 50;

const VIEWS = ["toutes", "changent", "figees", "sans"] as const;
type View = (typeof VIEWS)[number];

const inView = (view: View, changing: Set<string>) => (row: ManagerPriceRow) => {
  switch (view) {
    case "changent":
      return changing.has(row.athleteId);
    case "figees":
      return row.frozen;
    case "sans":
      return row.suggestion === null;
    default:
      return true;
  }
};

const href = (view: View, shown = PAGE) =>
  `/admin/manager/cotes?vue=${view}${shown > PAGE ? `&n=${shown}` : ""}`;

/**
 * Manager › Cotes (#1265): the curve that prices the athletes, then each athlete's current and
 * suggested price with the detail (level, participation); the admin applies them all at once.
 */
export default async function ManagerPricesPage({
  searchParams,
}: {
  searchParams: Promise<{ vue?: string; n?: string }>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const view: View = VIEWS.find((v) => v === search.vue) ?? "toutes";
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
    <AdminShell title={messages.managerRules.title} section="manager">
      <ManagerTabs current="prices" />
      <div>
        <h2 className="font-display text-2xl font-extrabold uppercase leading-tight">{t.title}</h2>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>
      {loaded === null ? (
        <ErrorNotice
          retryHref="/admin/manager/cotes"
          message={messages.errors.ATHLETES_UNAVAILABLE}
        />
      ) : (
        <Prices {...loaded} view={view} shown={shown} />
      )}
    </AdminShell>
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
  view: View;
  shown: number;
}) {
  const t = messages.adminManagerPrices;
  const changing = changedPrices(rows);
  const changingIds = new Set(changing.map((r) => r.athleteId));
  const counts: Record<View, number> = {
    toutes: rows.length,
    changent: changing.length,
    figees: rows.filter((r) => r.frozen).length,
    sans: rows.filter((r) => r.suggestion === null).length,
  };
  const labels: Record<View, string> = {
    toutes: t.all,
    changent: t.changing,
    figees: t.frozen,
    sans: t.missing,
  };
  const listed = rows.filter(inView(view, changingIds));
  const last = Math.round(pricing.participation.lastSeasonWeight * 100);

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
        <p className="text-sm text-muted-foreground">{t.seasons(last, 100 - last)}</p>
      </section>

      <nav aria-label={t.views} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={href(v)}
            aria-current={v === view ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-4 font-bold",
              v === view
                ? "border-brand bg-brand text-brand-foreground"
                : "border-border text-foreground",
            )}
          >
            {labels[v]} <span className="font-mono tabular-nums">{counts[v]}</span>
          </Link>
        ))}
      </nav>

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

      <ApplyPrices count={changing.length} frozen={counts.figees} />
    </>
  );
}

function PriceRow({ row }: { row: ManagerPriceRow }) {
  const t = messages.adminManagerPrices;
  const suggested = row.suggestion?.price ?? null;
  const gap = suggested !== null && row.current !== null ? suggested - row.current : 0;
  const note = row.frozen ? t.keptNote : suggested === null ? t.missingNote : null;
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
