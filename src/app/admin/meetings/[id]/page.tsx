import { notFound } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { getRaceMeeting } from "@/application/race-history";
import { SubmitButton } from "@/components/account/submit-button";
import { createSupabaseRaceHistoryRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { ActionNotice, AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { deleteMeetingAction, undoMeetingImportAction } from "../actions";
import { MeetingImport } from "../meeting-import";

const text = messages.adminRaces;

/** A meeting of the past (#1264): its athletes, then paste it again, correct it or delete it. */
export default async function AdminMeetingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ enregistre?: string; crees?: string; annule?: string; erreur?: string }>;
}) {
  const { client } = await adminOnly();
  const { id } = await params;
  const { enregistre, crees, annule, erreur } = await searchParams;
  const created = /^\d{1,3}$/.test(crees ?? "") ? Number(crees) : 0;
  const error = erreur && erreur in messages.errors ? messages.errors[erreur as ErrorCode] : null;
  let meeting;
  try {
    meeting = await getRaceMeeting({ races: createSupabaseRaceHistoryRepository(client) }).execute({
      meetingId: id,
    });
  } catch (e) {
    if (e instanceof UseCaseError && e.code === "MEETING_NOT_FOUND") notFound();
    throw e;
  }
  const athletes = [...new Map(meeting.entries.map((e) => [e.athleteId, e])).values()];

  return (
    <AdminShell title={meeting.name} back={{ href: "/admin/meetings", label: text.title }}>
      <ActionNotice saved={Boolean(enregistre) || Boolean(annule)} error={error} />
      {enregistre && created > 0 && (
        <form
          action={undoMeetingImportAction}
          className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
        >
          <input type="hidden" name="meetingId" value={meeting.meetingId} />
          <p className="text-sm text-muted-foreground">{text.importUndoHint}</p>
          <SubmitButton variant="outline" pendingLabel={text.importUndoing}>
            {text.importUndo(created)}
          </SubmitButton>
        </form>
      )}
      <p className="text-sm text-muted-foreground">
        {text.day(meeting.heldOn)} · {text.levels[meeting.level]} · {text.kinds[meeting.kind]}
      </p>
      <section aria-labelledby="meeting-athletes" className="flex flex-col gap-2">
        <h2 id="meeting-athletes" className="font-bold">
          {text.entries} · {text.athletes(athletes.length)}
        </h2>
        <ul className="flex flex-col gap-1.5">
          {athletes.map((a) => (
            <li
              key={a.athleteId}
              className="rounded-card border border-border bg-card px-3.5 py-2.5"
            >
              <a
                href={`/admin/athletes/${a.slug}`}
                className="inline-flex min-h-11 items-center break-words font-semibold text-brand underline dark:text-secondary"
              >
                {a.name}
              </a>
              <span className="block text-sm text-muted-foreground">
                {meeting.entries
                  .filter((e) => e.athleteId === a.athleteId)
                  .map((e) => e.event || text.noEvent)
                  .join(", ")}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <details className="rounded-card border border-border bg-card p-3.5">
        <summary className="flex min-h-11 cursor-pointer items-center font-bold">
          {text.reimport}
        </summary>
        <p className="pb-3 text-sm text-muted-foreground">{text.reimportHint}</p>
        <MeetingImport
          defaults={{
            meetingId: meeting.meetingId,
            name: meeting.name,
            heldOn: meeting.heldOn,
            level: meeting.level,
            kind: meeting.kind,
          }}
        />
      </details>
      <details className="rounded-card border-2 border-dashed border-border p-3.5">
        <summary className="flex min-h-11 cursor-pointer items-center font-bold">
          {text.deleteTitle}
        </summary>
        <form action={deleteMeetingAction} className="flex flex-col gap-3 pt-2">
          <input type="hidden" name="meetingId" value={meeting.meetingId} />
          <p className="text-sm text-muted-foreground">{text.deleteHint}</p>
          <SubmitButton variant="outline" pendingLabel={text.deleting}>
            {text.deleteSubmit(meeting.name)}
          </SubmitButton>
        </form>
      </details>
    </AdminShell>
  );
}
