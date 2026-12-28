import Link from "next/link";

import { listDisciplines } from "@/application/disciplines";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  listAthletesByQuality,
  proposeDeducedDisciplines,
  proposePrices,
  proposeSafeWikidataLinks,
  readAthleteQuality,
} from "@/application/athlete-quality";
import {
  listAthletesToReview,
  listAthletesToReviewOnWorldAthletics,
} from "@/application/edit-athlete";
import { listAthleteCountries, searchAthletesPage } from "@/application/list-athletes";
import { ErrorNotice } from "@/components/error-notice";
import { FilterChips } from "@/components/ui/filter-chips";
import { ChipStatus } from "@/components/ui/chip-status";
import { CountryFlag } from "@/components/athletes/country-flag";
import { missesCatalogueForMainDiscipline } from "@/domain/manager-catalogue";
import type { Discipline } from "@/domain/discipline";
import { createSupabaseAthleteAdminRepository, createSupabaseDisciplineRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { AddMenu } from "./add-menu";
import { DuplicateCard } from "./duplicate-card";
import {
  createAthleteAction,
  reviewDuplicateAction,
  undoDeducedDisciplinesAction,
  undoProposedPricesAction,
  undoSafeWikidataLinksAction,
} from "./actions";
import { PricedCard } from "./priced-card";
import { pricingInput } from "./pricing-input";
import { DeducedCard } from "./deduced-card";
import { SafeLinksCard } from "./safe-links-card";
import { PasteAthletes } from "./paste-athletes";
import { AthletesToLink } from "./to-link";
import { AthletesToLinkOnWorldAthletics } from "./to-link-world-athletics";
import { singleParams } from "@/app/search-params";

/** Athletes listed at once: the search and the paging happen in the database. */
const ATHLETES_SHOWN = 50;

const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base";

export default async function AdminAthletesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    discipline?: string;
    sexe?: string;
    pays?: string;
    erreur?: string;
    enregistre?: string;
    supprime?: string;
    qualite?: string;
    pasdoublon?: string;
    ajoutees?: string;
    lot?: string;
    ajout?: string;
    annule?: string;
    prixok?: string;
    lotprix?: string;
    prixannule?: string;
    reliees?: string;
    lotliens?: string;
    liensannules?: string;
  }>;
}) {
  const { client } = await adminOnly();
  const search = singleParams(await searchParams);
  const q = (search.q ?? "").slice(0, 60);
  const filter: { discipline?: string; gender?: "F" | "M"; country?: string } = {
    discipline: search.discipline || undefined,
    gender: search.sexe === "F" || search.sexe === "M" ? search.sexe : undefined,
    country: search.pays?.slice(0, 3) || undefined,
  };
  const qualityKinds = ["to_link", "duplicates", "no_discipline", "no_price", "no_record"] as const;
  const quality = qualityKinds.find((k) => k === search.qualite);
  const error =
    search.erreur && search.erreur in messages.errors
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  let page: Awaited<ReturnType<ReturnType<typeof searchAthletesPage>["execute"]>> | "error";
  let countries: string[] = [];
  let toLink: Awaited<ReturnType<ReturnType<typeof listAthletesToReview>["execute"]>> = [];
  let toLinkOnWorldAthletics: Awaited<
    ReturnType<ReturnType<typeof listAthletesToReviewOnWorldAthletics>["execute"]>
  > = [];
  let disciplines: Discipline[] = [];
  let health: Awaited<ReturnType<ReturnType<typeof readAthleteQuality>["execute"]>> | null = null;
  try {
    [page, countries, disciplines, toLink, health, toLinkOnWorldAthletics] = await Promise.all([
      quality
        ? listAthletesByQuality({ athletes: createSupabaseAthleteAdminRepository(client) }).execute(
            {
              kind: quality,
              limit: ATHLETES_SHOWN,
            },
          )
        : searchAthletesPage({ athletes: createSupabaseAthleteAdminRepository(client) }).execute({
            query: q,
            ...filter,
            limit: ATHLETES_SHOWN,
          }),
      listAthleteCountries({ athletes: createSupabaseAthleteAdminRepository(client) }).execute(),
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
      listAthletesToReview({ athletes: createSupabaseAthleteAdminRepository(client) }).execute(),
      readAthleteQuality({ athletes: createSupabaseAthleteAdminRepository(client) }).execute(),
      listAthletesToReviewOnWorldAthletics({
        athletes: createSupabaseAthleteAdminRepository(client),
      }).execute(),
    ]);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    page = "error" as const;
  }
  let deduced: Awaited<ReturnType<ReturnType<typeof proposeDeducedDisciplines>["execute"]>> = [];
  if (quality === "no_discipline") {
    try {
      deduced = await proposeDeducedDisciplines({
        athletes: createSupabaseAthleteAdminRepository(client),
        disciplines: createSupabaseDisciplineRepository(client),
      }).execute();
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
    }
  }
  let proposed: Awaited<ReturnType<ReturnType<typeof proposePrices>["execute"]>> | null = null;
  if (quality === "no_price") {
    try {
      const input = await pricingInput(client);
      if (input) {
        proposed = await proposePrices({
          athletes: createSupabaseAthleteAdminRepository(client),
        }).execute(input);
      }
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
    }
  }
  let safeLinks = 0;
  if (quality === "to_link") {
    try {
      safeLinks = (
        await proposeSafeWikidataLinks({
          athletes: createSupabaseAthleteAdminRepository(client),
        }).execute()
      ).length;
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
    }
  }
  const linked = Number(search.reliees);
  const deducedAthletes = new Set(deduced.map((p) => p.athleteId)).size;
  const added = Number(search.ajoutees);
  const priced = Number(search.prixok);
  // The same counters as the chips, plus the gaps between a record and a source.
  const queueTotal = health ? Object.values(health.counts).reduce((sum, n) => sum + n, 0) : 0;
  const shown = page === "error" ? [] : page.items;
  const total = page === "error" ? 0 : page.total;

  return (
    <AdminShell title={messages.adminAthletes.title} section="athletes">
      {error && (
        <p
          role="alert"
          className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
        >
          {error}
        </p>
      )}
      {search.enregistre && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminAthletes.saved}
        </p>
      )}
      {search.supprime && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminAthletes.deletion.deleted}
        </p>
      )}
      {search.pasdoublon && !error && (
        <form
          action={reviewDuplicateAction}
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          <span>{messages.adminAthletes.duplicate.marked}</span>
          <input type="hidden" name="undo" value="1" />
          <input type="hidden" name="aId" value={search.pasdoublon.split("_")[0] ?? ""} />
          <input type="hidden" name="bId" value={search.pasdoublon.split("_")[1] ?? ""} />
          <button type="submit" className="min-h-11 shrink-0 px-2 underline">
            {messages.adminAthletes.duplicate.undo}
          </button>
        </form>
      )}
      {Number.isInteger(added) && search.ajoutees && !error && (
        <form
          action={undoDeducedDisciplinesAction}
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          <span>
            {added > 0
              ? messages.adminAthletes.deduced.done(added)
              : messages.adminAthletes.deduced.nothing}
          </span>
          {search.lot && (
            <>
              <input type="hidden" name="batch" value={search.lot} />
              <button type="submit" className="min-h-11 shrink-0 px-2 underline">
                {messages.adminAthletes.deduced.undo}
              </button>
            </>
          )}
        </form>
      )}
      {Number.isInteger(priced) && search.prixok && !error && (
        <form
          action={undoProposedPricesAction}
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          <span>
            {priced > 0
              ? messages.adminAthletes.proposedPrices.done(priced)
              : messages.adminAthletes.proposedPrices.nothing}
          </span>
          {search.lotprix && (
            <>
              <input type="hidden" name="batch" value={search.lotprix} />
              <button type="submit" className="min-h-11 shrink-0 px-2 underline">
                {messages.adminAthletes.proposedPrices.undo}
              </button>
            </>
          )}
        </form>
      )}
      {search.prixannule && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminAthletes.proposedPrices.undone}
        </p>
      )}
      {Number.isInteger(linked) && search.reliees && !error && (
        <form
          action={undoSafeWikidataLinksAction}
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          <span>
            {linked > 0
              ? messages.adminAthletes.safeLinks.done(linked)
              : messages.adminAthletes.safeLinks.nothing}
          </span>
          {search.lotliens && (
            <>
              <input type="hidden" name="batch" value={search.lotliens} />
              <button type="submit" className="min-h-11 shrink-0 px-2 underline">
                {messages.adminAthletes.safeLinks.undo}
              </button>
            </>
          )}
        </form>
      )}
      {search.liensannules && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminAthletes.safeLinks.undone}
        </p>
      )}
      {search.annule && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {messages.adminAthletes.deduced.undone}
        </p>
      )}
      <AddMenu />
      {health && (
        <section aria-label={messages.adminAthletes.quality.title} className="flex flex-col gap-2">
          <h2 className="font-bold">{messages.adminAthletes.quality.title}</h2>
          <FilterChips
            label={messages.adminAthletes.quality.title}
            selected={quality ?? ""}
            chips={qualityKinds.map((k) => ({
              id: k,
              label: messages.adminAthletes.quality[k],
              count: health.counts[k],
            }))}
            hrefOf={(id) => (id === quality ? "/admin/athletes" : `/admin/athletes?qualite=${id}`)}
          />
        </section>
      )}
      {queueTotal > 0 && (
        <section
          aria-label={messages.adminAthletes.queue.title}
          className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
        >
          <p className="text-sm text-muted-foreground">{messages.adminAthletes.queue.entryHint}</p>
          <Link
            href="/admin/athletes/a-traiter"
            className="flex min-h-11 items-center justify-center rounded-full bg-primary px-4 font-bold text-primary-foreground"
          >
            {messages.adminAthletes.queue.entry(queueTotal)}
          </Link>
        </section>
      )}
      {quality === "no_discipline" && deducedAthletes > 0 && (
        <DeducedCard count={deducedAthletes} />
      )}
      {quality === "no_price" && proposed && proposed.prices.length > 0 && (
        <PricedCard count={proposed.prices.length} withoutMark={proposed.withoutMark} />
      )}
      {quality === "to_link" && safeLinks > 0 && <SafeLinksCard count={safeLinks} />}
      {health?.duplicate && (!quality || quality === "duplicates") && (
        <DuplicateCard duplicate={health.duplicate} />
      )}
      <AthletesToLink athletes={toLink} />
      <AthletesToLinkOnWorldAthletics athletes={toLinkOnWorldAthletics} />
      {search.ajout === "coller" && (
        <section
          aria-label={messages.adminAthletes.paste.title}
          className="rounded-card border border-border bg-card p-3.5"
        >
          <h2 className="font-bold">{messages.adminAthletes.paste.title}</h2>
          <PasteAthletes />
        </section>
      )}
      {(search.ajout === "creer" || !!error) && (
        <section
          aria-label={messages.adminAthletes.create}
          className="rounded-card border border-border bg-card p-3.5"
        >
          <h2 className="font-bold">{messages.adminAthletes.create}</h2>
          <form action={createAthleteAction} className="mt-2 flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {messages.adminAthletes.name}
              <input name="name" required className={field} />
            </label>
            <div className="flex gap-3">
              <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                {messages.import.country}
                <input
                  name="countryCode"
                  required
                  maxLength={3}
                  className={`${field} font-mono uppercase`}
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                {messages.adminAthletes.gender}
                <select name="gender" defaultValue="F" className={field}>
                  {(["F", "M", "X"] as const).map((g) => (
                    <option key={g} value={g}>
                      {messages.events.gender[g]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {messages.adminAthletes.mainDiscipline}
              <select name="discipline" required defaultValue="" className={field}>
                <option value="" disabled>
                  {messages.adminAthletes.choose}
                </option>
                {disciplines.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="min-h-11 rounded-full bg-primary px-4 font-bold text-primary-foreground"
            >
              {messages.adminAthletes.createSubmit}
            </button>
          </form>
        </section>
      )}
      <form method="get" role="search" className="flex flex-col gap-2">
        <div className="flex gap-2">
          <label htmlFor="athlete-q" className="sr-only">
            {messages.startList.search}
          </label>
          <input
            id="athlete-q"
            type="search"
            name="q"
            defaultValue={q}
            placeholder={messages.startList.search}
            className="min-h-12 flex-1 rounded-xl border-2 border-border bg-card px-3.5 text-base"
          />
          <button
            type="submit"
            className="min-h-12 rounded-full bg-primary px-5 font-bold text-primary-foreground"
          >
            {messages.adminLog.apply}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {messages.adminAthletes.filterDiscipline}
            <select name="discipline" defaultValue={filter.discipline ?? ""} className={field}>
              <option value="">{messages.adminAthletes.all}</option>
              {disciplines.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {messages.adminAthletes.filterGender}
            <select name="sexe" defaultValue={filter.gender ?? ""} className={field}>
              <option value="">{messages.adminAthletes.all}</option>
              <option value="F">{messages.events.gender.F}</option>
              <option value="M">{messages.events.gender.M}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {messages.adminAthletes.filterCountry}
            <select name="pays" defaultValue={filter.country ?? ""} className={field}>
              <option value="">{messages.adminAthletes.all}</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-sm text-muted-foreground">{messages.adminAthletes.found(total)}</p>
      </form>
      {page === "error" ? (
        <ErrorNotice retryHref="/admin/athletes" message={messages.errors.ATHLETES_UNAVAILABLE} />
      ) : shown.length === 0 ? (
        <p className="rounded-card bg-muted p-4">{messages.startList.noMatch}</p>
      ) : (
        <ul aria-label={messages.adminAthletes.title} className="flex flex-col">
          {shown.map((a) => (
            <li key={a.athleteId} className="border-b border-border">
              <Link
                href={`/admin/athletes/${a.slug}`}
                className="flex min-h-12 items-center gap-3 py-2"
              >
                <span aria-hidden="true">
                  <CountryFlag code={a.countryCode} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="break-words font-semibold">{a.name}</span>
                  {missesCatalogueForMainDiscipline(a) && (
                    <ChipStatus tone="gold" className="self-start whitespace-normal">
                      {messages.adminAthletes.offCatalogueNoMainDiscipline}
                    </ChipStatus>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {a.countryCode} · {messages.events.gender[a.gender]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
