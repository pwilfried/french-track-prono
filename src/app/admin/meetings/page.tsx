import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import { listRaceMeetings, type RaceMeetingSummary } from "@/application/race-history";
import { ErrorNotice } from "@/components/error-notice";
import { createSupabaseRaceHistoryRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { ActionNotice, AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { MeetingImport } from "./meeting-import";

const text = messages.adminRaces;

/** The meetings of the past (#1264): drop one, see those saved. */
export default async function AdminMeetingsPage({
  searchParams,
}: {
  searchParams: Promise<{ supprime?: string }>;
}) {
  const { client } = await adminOnly();
  const { supprime } = await searchParams;
  let meetings: RaceMeetingSummary[] | "error";
  try {
    meetings = await listRaceMeetings({
      races: createSupabaseRaceHistoryRepository(client),
    }).execute();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    meetings = "error";
  }

  return (
    <AdminShell title={text.title}>
      {supprime && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {text.deleted}
        </p>
      )}
      <ActionNotice saved={false} error={null} />
      <p className="text-sm text-muted-foreground">{text.intro}</p>
      <section
        aria-labelledby="new-meeting"
        className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
      >
        <h2 id="new-meeting" className="font-bold">
          {text.newMeeting}
        </h2>
        <MeetingImport
          defaults={{
            meetingId: null,
            name: "",
            heldOn: "",
            level: "diamond_league",
            kind: "results",
          }}
        />
      </section>
      <section aria-labelledby="meetings-list" className="flex flex-col gap-2">
        <h2 id="meetings-list" className="font-bold">
          {text.list}
        </h2>
        {meetings === "error" ? (
          <ErrorNotice
            retryHref="/admin/meetings"
            message={messages.errors.RACE_HISTORY_UNAVAILABLE}
          />
        ) : meetings.length === 0 ? (
          <p className="rounded-card bg-muted p-4 text-sm">{text.empty}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {meetings.map((m) => (
              <li key={m.meetingId}>
                <Link
                  href={`/admin/meetings/${m.meetingId}`}
                  className="flex min-h-11 flex-col rounded-card border border-border bg-card px-3.5 py-2.5"
                >
                  <span className="break-words font-semibold">{m.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {text.day(m.heldOn)} · {text.levels[m.level]} · {text.kinds[m.kind]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminShell>
  );
}
