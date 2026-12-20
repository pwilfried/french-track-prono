import type { FileRecord, RecordGap } from "@/application/edit-athlete";
import { SubmitButton } from "@/components/account/submit-button";
import { Lock } from "@/components/game/icons";

import { messages } from "../../../messages.fr";
import { settleRecordGapAction } from "../actions";

const text = messages.adminAthletes.recordGap;

const readDay = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Paris",
});

/** The fields every gap form sends. */
function Fields({ slug, athleteId, gap }: { slug: string; athleteId: string; gap: RecordGap }) {
  return (
    <>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="athleteId" value={athleteId} />
      <input type="hidden" name="discipline" value={gap.discipline} />
      <input type="hidden" name="kind" value={gap.kind} />
    </>
  );
}

/** Under a PB or SB: where it comes from, with a lock when the admin typed it (#1319). */
export function RecordSourceLine({ record }: { record: FileRecord | undefined }) {
  if (!record?.source) return null;
  const manual = record.verified && record.source === "admin";
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {manual && <Lock width={14} height={14} aria-hidden="true" />}
      {messages.adminAthletes.recordSource[record.source]}
    </p>
  );
}

/**
 * A value read by a source, different from the manual one (#1319): « Garder » or « Prendre »,
 * then the message of the choice with its « Annuler ».
 */
export function RecordGapBox({
  slug,
  athleteId,
  gap,
  current,
  justSettled,
}: {
  slug: string;
  athleteId: string;
  gap: RecordGap;
  /** The manual mark the source disagrees with. */
  current: string | null;
  /** The choice the admin just made on this gap, for its message. */
  justSettled: "keep" | "take" | "reopen" | null;
}) {
  const source = text.source[gap.source];
  if (gap.settled !== null) {
    if (justSettled !== "keep" && justSettled !== "take") return null;
    return (
      <div
        role="status"
        className="flex items-center justify-between gap-3 rounded-xl bg-success/15 px-3 py-2 text-sm font-semibold text-success-text"
      >
        <span>{gap.settled === "kept" ? text.kept : text.taken(source)}</span>
        <form action={settleRecordGapAction}>
          <Fields slug={slug} athleteId={athleteId} gap={gap} />
          <input type="hidden" name="choice" value="reopen" />
          <SubmitButton variant="outline" pendingLabel={text.undoing} className="min-h-11">
            {text.undo}
          </SubmitButton>
        </form>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border-2 border-game-gold-stroke bg-game-gold/15 p-3">
      {justSettled === "reopen" && (
        <p role="status" className="text-sm font-semibold">
          {text.reopened}
        </p>
      )}
      <p className="text-sm">{text.says(source, gap.mark, readDay.format(new Date(gap.readAt)))}</p>
      <div className="flex gap-2">
        {current && (
          <form action={settleRecordGapAction} className="flex-1">
            <Fields slug={slug} athleteId={athleteId} gap={gap} />
            <input type="hidden" name="choice" value="keep" />
            <SubmitButton variant="outline" pendingLabel={text.keeping} className="min-h-11 w-full">
              {text.keep(current)}
            </SubmitButton>
          </form>
        )}
        <form action={settleRecordGapAction} className="flex-1">
          <Fields slug={slug} athleteId={athleteId} gap={gap} />
          <input type="hidden" name="choice" value="take" />
          <SubmitButton pendingLabel={text.taking} className="min-h-11 w-full">
            {text.take(gap.mark)}
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
