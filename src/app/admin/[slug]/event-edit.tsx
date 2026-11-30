import { utcToParis } from "@/domain/competition";
import type { EventDetail } from "@/domain/event";
import { ROUNDS } from "@/domain/rounds";

import { messages } from "../../messages.fr";
import { deleteEventAction, editEventAction } from "../competitions/actions";

const field = "min-h-12 w-full rounded-xl border-2 border-border bg-card px-3 text-base";
const LOCKS = [0, 5, 15, 30, 60];

/** The lock list: the event's own gap when it is one a player could see (#1207). */
function LockSelect({ defaultValue }: { defaultValue: number }) {
  const t = messages.adminCompetitions;
  const locks = LOCKS.includes(defaultValue)
    ? LOCKS
    : [...LOCKS, defaultValue].sort((a, b) => a - b);
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold">
      {t.lock}
      <select name="lockMinutes" defaultValue={String(defaultValue)} className={field}>
        {locks.map((m) => (
          <option key={m} value={m}>
            {t.lockBefore(m)}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Correct an event (#293): round, Paris time, lock; delete it while nobody predicted it. A locked
 * event shows since when instead of the lock list; it reopens only with « Rouvrir les pronos »,
 * never once its result is in (#1207).
 */
export function EventEdit({
  event,
  locked,
  hasResult,
}: {
  event: EventDetail;
  locked: boolean;
  hasResult: boolean;
}) {
  const t = messages.adminCompetitions;
  const lock = Math.round((Date.parse(event.startsAt) - Date.parse(event.lockAt)) / 60000);
  return (
    <details className="rounded-card border-2 border-dashed border-border p-3.5">
      <summary className="flex min-h-11 cursor-pointer items-center font-bold">
        {t.editEvent}
      </summary>
      <form action={editEventAction} className="flex flex-col gap-3 pt-2">
        <input type="hidden" name="eventSlug" value={event.slug} />
        <p className="text-sm text-muted-foreground">{t.editEventHint}</p>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {t.round}
          <select name="round" defaultValue={event.round} className={field}>
            {ROUNDS.map((r) => (
              <option key={r} value={r}>
                {messages.rounds.name[r]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t.localStart}
            <input
              type="datetime-local"
              name="localStart"
              required
              defaultValue={utcToParis(event.startsAt)}
              className={field}
            />
          </label>
          <p className="-mt-1.5 text-sm text-muted-foreground">{t.timeHint}</p>
          {!locked ? (
            <LockSelect defaultValue={lock} />
          ) : (
            <div className="group flex flex-col gap-3">
              <p className="text-sm font-semibold">{t.lockedSince(event.lockAt)}</p>
              {hasResult ? (
                <p className="-mt-1.5 text-sm text-muted-foreground">{t.resultLocked}</p>
              ) : (
                <>
                  <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                    <input type="checkbox" name="reopen" value="1" className="size-5" />
                    {t.reopen}
                  </label>
                  <div className="hidden flex-col gap-3 group-has-[input:checked]:flex">
                    <p className="-mt-1.5 text-sm text-muted-foreground">{t.reopenHint}</p>
                    <LockSelect defaultValue={LOCKS.includes(lock) ? lock : 0} />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        <button
          type="submit"
          className="min-h-12 rounded-full bg-brand font-bold text-brand-foreground"
        >
          {t.editEventSubmit}
        </button>
      </form>
      <form
        action={deleteEventAction}
        className="mt-4 flex flex-col gap-2 border-t border-border pt-3"
      >
        <input type="hidden" name="eventSlug" value={event.slug} />
        <input type="hidden" name="competition" value={event.competitionSlug ?? ""} />
        <p className="text-sm text-muted-foreground">{t.deleteEventHint}</p>
        <button
          type="submit"
          className="min-h-12 rounded-full border-2 border-primary font-bold text-accent-text"
        >
          {t.deleteEvent}
        </button>
      </form>
    </details>
  );
}
