import { notFound } from "next/navigation";

import type { ErrorCode } from "@/application/errors";
import { UseCaseError } from "@/application/errors";
import { getCompetitionFile } from "@/application/list-competitions";
import { getCompetitionRaceLevel } from "@/application/race-history";
import { SubmitButton } from "@/components/account/submit-button";
import { RACE_LEVELS } from "@/domain/race-history";
import {
  createSupabaseCompetitionAdminRepository,
  createSupabaseRaceHistoryRepository,
} from "@/infra";

import { messages } from "../../../../messages.fr";
import { adminOnly } from "../../../guard";
import { setCompetitionLevelAction } from "../../../meetings/actions";
import { deleteCompetitionAction, editCompetitionAction } from "../../actions";
import { ActionNotice, AdminShell } from "../../admin-shell";
import { CompetitionFields } from "../../competition-fields";

/** Correct a competition (#293), or delete it while nobody predicted it. */
export default async function EditCompetitionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ erreur?: string; niveau?: string }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const { erreur, niveau } = await searchParams;
  const error = erreur && erreur in messages.errors ? messages.errors[erreur as ErrorCode] : null;
  let file;
  let raceLevel;
  try {
    [file, raceLevel] = await Promise.all([
      getCompetitionFile({
        competitions: createSupabaseCompetitionAdminRepository(client),
      }).execute({ slug }),
      getCompetitionRaceLevel({ races: createSupabaseRaceHistoryRepository(client) }).execute({
        slug,
      }),
    ]);
  } catch (e) {
    if (e instanceof UseCaseError) notFound();
    throw e;
  }
  const t = messages.adminCompetitions;

  return (
    <AdminShell
      title={t.editTitle}
      back={{ href: `/admin/competitions/${slug}`, label: file.name }}
    >
      <ActionNotice saved={Boolean(niveau)} error={error} />
      <form action={editCompetitionAction} className="flex flex-col gap-4">
        <input type="hidden" name="slug" value={slug} />
        <CompetitionFields initial={file} />
        {file.eventList.length > 0 && (
          <label className="flex min-h-12 items-start gap-3 rounded-xl border-2 border-border bg-card px-3.5 py-3">
            <input type="hidden" name="previousStartsOn" value={file.startsOn} />
            <input
              type="checkbox"
              name="shiftEvents"
              value="1"
              defaultChecked
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold">{t.shiftEvents}</span>
              <span className="text-sm text-muted-foreground">
                {t.shiftEventsHint(file.eventList.length)}
              </span>
            </span>
          </label>
        )}
        <button
          type="submit"
          className="min-h-12 rounded-full bg-primary font-bold text-primary-foreground"
        >
          {t.editSubmit}
        </button>
      </form>
      <form
        action={setCompetitionLevelAction}
        className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
      >
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="competitionId" value={raceLevel.competitionId} />
        <label className="flex flex-col gap-1 font-bold">
          {messages.adminRaces.competitionLevel}
          <select
            name="level"
            defaultValue={raceLevel.level}
            className="min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base font-normal"
          >
            {RACE_LEVELS.map((level) => (
              <option key={level} value={level}>
                {messages.adminRaces.levels[level]}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-muted-foreground">{messages.adminRaces.competitionLevelHint}</p>
        <SubmitButton variant="outline" pendingLabel={messages.adminAthletes.savingProfile}>
          {messages.adminRaces.saveLevel}
        </SubmitButton>
      </form>
      <details className="rounded-card border-2 border-dashed border-border p-3.5">
        <summary className="flex min-h-11 cursor-pointer items-center font-bold">
          {t.deleteTitle}
        </summary>
        <form action={deleteCompetitionAction} className="flex flex-col gap-3 pt-2">
          <input type="hidden" name="slug" value={slug} />
          <p className="text-sm text-muted-foreground">{t.deleteHint}</p>
          <button
            type="submit"
            className="min-h-12 rounded-full border-2 border-primary font-bold text-accent-text"
          >
            {t.deleteSubmit(file.name)}
          </button>
        </form>
      </details>
    </AdminShell>
  );
}
