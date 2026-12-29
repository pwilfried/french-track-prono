import { notFound } from "next/navigation";

import { getPerformanceSheet } from "@/application/enter-performances";
import { UseCaseError } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { ErrorNotice } from "@/components/error-notice";
import { eventPhase } from "@/domain/countdown";
import { createSupabaseEventReader } from "@/infra";

import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { LockWarning } from "../lock-warning";
import { sheetPorts } from "../sheet-ports";
import { PerformanceForm, type PerformanceRow } from "./performance-form";

async function load(slug: string, client: Awaited<ReturnType<typeof adminOnly>>["client"]) {
  try {
    const event = await getEvent({
      events: createSupabaseEventReader(client),
    }).execute({ competitionSlug: null, eventSlug: slug });
    const sheet = await getPerformanceSheet(sheetPorts(client)).execute({
      eventId: event.id,
      competitionSlug: event.competitionSlug ?? null,
    });
    return { event, sheet };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "EVENT_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

/** The one results sheet of an event (#665): the podium of the predictions and the Manager marks. */
export default async function PerformancesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const loaded = await load(slug, client);
  const t = messages.performances;

  let rows: PerformanceRow[] = [];
  if (loaded !== "error") {
    const linedUp = new Set(loaded.sheet.linedUp);
    // A podium entered before the sheet existed (#665) starts it, so a correction keeps it.
    const performances =
      loaded.sheet.performances.length > 0
        ? loaded.sheet.performances
        : loaded.event.results.map((r) => ({
            athleteId: r.athleteId,
            status: "ok" as const,
            place: r.rank,
            mark: r.mark,
            records: [],
          }));
    rows = loaded.event.entries
      .map((entry): PerformanceRow => {
        const line = performances.find((p) => p.athleteId === entry.athleteId);
        return {
          athleteId: entry.athleteId,
          name: entry.name,
          countryCode: entry.countryCode,
          linedUp: linedUp.has(entry.athleteId),
          status: line?.status ?? "",
          place: line?.place === null || line === undefined ? "" : String(line.place),
          mark: line?.mark ?? "",
          records: line?.records ?? [],
        };
      })
      // Lined-up athletes first: their performances must not be missing.
      .sort((a, b) => Number(b.linedUp) - Number(a.linedUp) || a.name.localeCompare(b.name));
  }

  return (
    <AdminShell title={t.title} back={{ href: `/admin/${slug}`, label: t.back }} section="results">
      <div className="-mt-3">
        {loaded !== "error" && (
          <p className="text-sm text-muted-foreground">
            {messages.events.name(loaded.event.discipline, loaded.event.gender)}
          </p>
        )}
        <p className="mt-2 text-sm">{t.intro}</p>
      </div>
      {loaded === "error" ? (
        <ErrorNotice
          retryHref={`/admin/${slug}/performances`}
          message={messages.errors.PERFORMANCES_UNAVAILABLE}
        />
      ) : (
        <div className="-mx-4 flex flex-col gap-4 pb-5">
          {eventPhase(new Date(), loaded.event.lockAt) !== "locked" && (
            <div className="px-4">
              <LockWarning />
            </div>
          )}
          <PerformanceForm
            eventId={loaded.event.id}
            slug={slug}
            manager={loaded.sheet.manager}
            places={loaded.sheet.places}
            unit={loaded.event.markUnit ?? "time"}
            range={loaded.event.markRange}
            // A final with a result is no longer cancelled: it is corrected (#2302).
            cancelHref={loaded.event.results.length === 0 ? `/admin/${slug}#resultat` : null}
            initial={rows}
          />
        </div>
      )}
    </AdminShell>
  );
}
