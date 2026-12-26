"use client";

import { useId, useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { chipSurface } from "@/components/ui/filter-chips";
import { segmentedTrack, segmentSurface } from "@/components/ui/view-tabs";
import { TIME_ZONE } from "@/domain/competition";
import {
  SANCTION_REASON_MAX,
  sanctionReason,
  SUSPENSION_LENGTHS,
  suspensionEnd,
  type SuspensionLength,
} from "@/domain/player-suspension";
import { cn } from "@/lib/utils";

const text = messages.adminPlayers.sanction;

const endDay = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  timeZone: TIME_ZONE,
});

type Props = {
  /** « remove » deletes the account: no length, nothing the player will read. */
  kind: "suspend" | "remove";
  pseudo: string;
  open: boolean;
  onClose: () => void;
  onSubmit: (reason: string, length: SuspensionLength) => void;
  pending: boolean;
  /** Why the last try failed. */
  error: string | null;
};

/**
 * The sheet of a suspension or of a deletion (#1324, mock-up boards/1323): the length, a ready
 * reason in one tap or one's own, and what the player will read. The ready reasons fill the field,
 * so there is one reason only.
 */
export function SanctionSheet({ kind, pseudo, open, onClose, ...form }: Props) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={kind === "suspend" ? text.suspendTitle(pseudo) : text.removeTitle(pseudo)}
      game
    >
      {/* A new form each time: the choices of the last one do not come back. */}
      {open && <SanctionForm kind={kind} onClose={onClose} {...form} />}
    </BottomSheet>
  );
}

function SanctionForm({ kind, onClose, onSubmit, pending, error }: Omit<Props, "open" | "pseudo">) {
  const id = useId();
  const suspends = kind === "suspend";
  const [length, setLength] = useState<SuspensionLength>("7_days");
  // A suspension can be undone: its first reason is ready. A deletion cannot: nothing is.
  const [typed, setTyped] = useState<string>(suspends ? text.readyReasons[0] : "");
  const [now] = useState(() => new Date());
  const reason = sanctionReason(typed);
  const end = suspensionEnd(length, now);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason && !pending) onSubmit(reason, length);
      }}
    >
      {suspends ? (
        <fieldset className="flex flex-col">
          <legend className="mb-1.5 text-sm font-bold text-game-ink-soft">{text.length}</legend>
          <div className={cn(segmentedTrack, "grid-cols-3")}>
            {SUSPENSION_LENGTHS.map((l) => (
              <label
                key={l}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center justify-center text-sm has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-game-gold",
                  segmentSurface(l === length),
                  l === length ? "font-bold" : "font-semibold",
                )}
              >
                <input
                  type="radio"
                  name="length"
                  value={l}
                  checked={l === length}
                  onChange={() => setLength(l)}
                  className="sr-only"
                />
                {text.lengths[l]}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p>{text.removeBody}</p>
      )}

      <div className="flex flex-col gap-2">
        <div role="group" aria-label={text.reasons} className="flex flex-wrap gap-2">
          {text.readyReasons.map((ready) => (
            <button
              key={ready}
              type="button"
              aria-pressed={reason === ready}
              onClick={() => setTyped(ready)}
              className={chipSurface(reason === ready)}
            >
              {ready}
            </button>
          ))}
        </div>
        <label htmlFor={`${id}-reason`} className="text-sm font-bold text-game-ink-soft">
          {text.reason}
        </label>
        <textarea
          id={`${id}-reason`}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          maxLength={SANCTION_REASON_MAX}
          rows={2}
          aria-describedby={`${id}-hint`}
          className="rounded-xl border-2 border-game-edge-strong bg-transparent px-3 py-2 text-base focus-visible:border-game-gold focus-visible:outline-none"
        />
        <p id={`${id}-hint`} className="text-sm text-game-ink-soft">
          {suspends ? text.suspendHint : text.removeHint}
        </p>
      </div>

      {suspends && (
        <div className="flex flex-col gap-1 rounded-xl border border-game-edge-strong p-3">
          <p className="text-sm font-bold text-game-ink-soft">{text.previewTitle}</p>
          <p className="text-sm [overflow-wrap:anywhere]">
            {reason ? text.preview(end && endDay.format(end), reason) : text.noReason}
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 pb-1">
        <button type="button" onClick={onClose} className={GAME_OUTLINE_BUTTON}>
          {text.cancel}
        </button>
        <button
          type="submit"
          disabled={!reason || pending}
          className={cn(GAME_ACTION_BUTTON, "text-base")}
        >
          {pending ? text.pending : suspends ? text.suspend[length] : text.remove}
        </button>
      </div>
    </form>
  );
}
