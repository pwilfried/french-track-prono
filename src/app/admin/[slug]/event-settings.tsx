"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { SubmitButton } from "@/components/account/submit-button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Gear } from "@/components/game/icons";
import { MAX_CORRECTION_REASON } from "@/application/edit-competition";
import { utcToParis } from "@/domain/competition";
import type { EventDetail } from "@/domain/event";
import { ROUNDS } from "@/domain/rounds";

import { messages } from "../../messages.fr";
import { deleteEventAction, editEventAction } from "../competitions/actions";

const field =
  "min-h-12 w-full rounded-xl border-2 border-border bg-card px-3 text-base disabled:opacity-60";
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
 * The gear of an event (#1302): its time, round and lock in a sheet over the page, and deleting it
 * while nobody predicted it (#293). From the lock, the fields are blocked: only « Corriger une
 * erreur », with a reason, opens them again (the database refuses otherwise). A locked event keeps
 * its lock unless « Rouvrir les pronos », never once its result is in (#1207). `error`: the last
 * save of the sheet was refused; the sheet opens on it.
 */
export function EventSettings({
  event,
  locked,
  hasResult,
  error,
  asked = false,
}: {
  event: EventDetail;
  locked: boolean;
  hasResult: boolean;
  error: string | null;
  /** The address asks for the settings (`?reglages=1`): a postponed event (#2302). */
  asked?: boolean;
}) {
  const router = useRouter();
  const t = messages.adminCompetitions;
  const text = messages.adminEvent;
  const [open, setOpen] = useState(asked || error !== null);
  const [correcting, setCorrecting] = useState(false);
  const [reopen, setReopen] = useState(false);
  const lock = Math.round((Date.parse(event.startsAt) - Date.parse(event.lockAt)) / 60000);
  const frozen = locked && !correcting;
  const close = () => {
    setOpen(false);
    // So that the same link opens them again.
    if (asked) router.replace(`/admin/${event.slug}`, { scroll: false });
  };

  return (
    <>
      <button
        type="button"
        aria-label={text.settings}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card text-xl"
      >
        <Gear />
      </button>
      <BottomSheet open={open} onClose={close} title={text.settings}>
        <form action={editEventAction} className="flex flex-col gap-3">
          <input type="hidden" name="eventSlug" value={event.slug} />
          <p className="rounded-2xl bg-muted px-3.5 py-3 text-sm">{text.settingsNote}</p>
          {error && (
            <p role="alert" className="text-sm font-semibold text-accent-text">
              {error}
            </p>
          )}
          {locked && (
            <>
              <p className="text-sm font-semibold">{t.lockedSince(event.lockAt)}</p>
              <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
                <input
                  type="checkbox"
                  checked={correcting}
                  onChange={(e) => setCorrecting(e.target.checked)}
                  className="size-5"
                />
                {text.correct}
              </label>
            </>
          )}
          <fieldset disabled={frozen} className="flex min-w-0 flex-col gap-3">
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
            ) : hasResult ? (
              <p className="text-sm text-muted-foreground">{t.resultLocked}</p>
            ) : (
              <>
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input
                    type="checkbox"
                    name="reopen"
                    value="1"
                    checked={reopen}
                    onChange={(e) => setReopen(e.target.checked)}
                    className="size-5"
                  />
                  {t.reopen}
                </label>
                {reopen && (
                  <>
                    <p className="-mt-1.5 text-sm text-muted-foreground">{t.reopenHint}</p>
                    <LockSelect defaultValue={LOCKS.includes(lock) ? lock : 0} />
                  </>
                )}
              </>
            )}
            {locked && (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                {text.reason}
                <input name="reason" required maxLength={MAX_CORRECTION_REASON} className={field} />
                <span className="text-sm font-normal text-muted-foreground">{text.reasonHint}</span>
              </label>
            )}
            <SubmitButton pendingLabel={messages.startList.saving} disabled={frozen}>
              {t.editEventSubmit}
            </SubmitButton>
          </fieldset>
        </form>
        <form
          action={deleteEventAction}
          className="mt-4 flex flex-col gap-2 border-t border-border pt-3"
        >
          <input type="hidden" name="eventSlug" value={event.slug} />
          <input type="hidden" name="competition" value={event.competitionSlug ?? ""} />
          <p className="text-sm text-muted-foreground">{t.deleteEventHint}</p>
          <SubmitButton variant="outline" pendingLabel={messages.startList.saving}>
            {t.deleteEvent}
          </SubmitButton>
        </form>
      </BottomSheet>
    </>
  );
}
