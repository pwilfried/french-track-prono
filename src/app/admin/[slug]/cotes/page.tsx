import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { ErrorNotice } from "@/components/error-notice";
import { eventPhase } from "@/domain/countdown";
import { createSupabaseEventReader } from "@/infra";

import { messages } from "../../../messages.fr";
import { ActionNotice, AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { loadOddsForm } from "./odds-data";
import { OddsForm } from "./odds-form";

async function load(slug: string, client: Awaited<ReturnType<typeof adminOnly>>["client"]) {
  try {
    const event = await getEvent({
      events: createSupabaseEventReader(client),
    }).execute({ competitionSlug: null, eventSlug: slug });
    return { event, ...(await loadOddsForm(event, client)) };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "EVENT_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

export default async function OddsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ enregistre?: string }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const { enregistre } = await searchParams;
  const loaded = await load(slug, client);
  const back = { href: `/admin/${slug}`, label: messages.startList.back };

  if (loaded === "error") {
    return (
      <AdminShell title={messages.odds.title} back={back} section="results">
        <ErrorNotice
          retryHref={`/admin/${slug}/cotes`}
          message={messages.errors.ODDS_UNAVAILABLE}
        />
      </AdminShell>
    );
  }
  const { event, odds, suggestion, startList } = loaded;
  const locked = eventPhase(new Date(), event.lockAt) === "locked";
  return (
    <AdminShell
      title={messages.odds.titleOf(messages.events.name(event.discipline, event.gender))}
      back={back}
      section="results"
    >
      {!locked && <p className="-mt-2 text-sm text-muted-foreground">{messages.odds.intro}</p>}
      <p className="rounded-2xl bg-gold-soft px-3.5 py-3 text-sm font-semibold text-gold-ink">
        {locked ? messages.odds.locked : messages.odds.notice}
      </p>
      <ActionNotice saved={!!enregistre} error={null} />
      {!odds && suggestion && !locked && (
        <p className="rounded-2xl bg-brand-soft px-3.5 py-3 text-sm font-semibold text-brand-ink">
          {messages.odds.suggestedNotice}
        </p>
      )}
      <div className="-mx-4">
        <OddsForm
          eventId={event.id}
          slug={slug}
          initial={odds}
          suggestion={suggestion}
          startList={startList}
          locked={locked}
        />
      </div>
    </AdminShell>
  );
}
