import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { listStartListCandidates } from "@/application/list-start-list-candidates";
import { ErrorNotice } from "@/components/error-notice";
import {
  createPublicSupabaseClient,
  createSupabaseEventReader,
  createSupabaseStartListRepository,
} from "@/infra";

import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { ImportForm } from "./import-form";

async function load(slug: string, client: Awaited<ReturnType<typeof adminOnly>>["client"]) {
  try {
    const event = await getEvent({
      events: createSupabaseEventReader(createPublicSupabaseClient()),
    }).execute({ competitionSlug: null, eventSlug: slug });
    const candidates = await listStartListCandidates({
      startLists: createSupabaseStartListRepository(client),
    }).execute({ gender: event.gender, discipline: event.discipline, eventId: event.id });
    return { event, candidates };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "EVENT_NOT_FOUND") notFound();
      return "error" as const;
    }
    throw error;
  }
}

export default async function ImportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const loaded = await load(slug, client);

  return (
    <AdminShell
      title={messages.import.title}
      back={{ href: `/admin/${slug}/depart`, label: messages.startList.title }}
      section="results"
    >
      {loaded !== "error" && (
        <p className="-mt-3 text-sm text-muted-foreground">
          {messages.events.name(loaded.event.discipline, loaded.event.gender)}
        </p>
      )}
      {loaded === "error" ? (
        <ErrorNotice
          retryHref={`/admin/${slug}/import`}
          message={messages.errors.START_LIST_UNAVAILABLE}
        />
      ) : (
        <div className="-mx-4 pb-5">
          <ImportForm
            eventId={loaded.event.id}
            slug={slug}
            gender={loaded.event.gender}
            candidates={loaded.candidates}
          />
        </div>
      )}
    </AdminShell>
  );
}
