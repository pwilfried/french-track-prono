"use client";

import { useRef, useState } from "react";

import { applyPick, type PickableAthlete, type PickChange } from "@/domain/national-team-picks";
import { reportError } from "@/lib/report-error";

/** Saves one pick; `error` is the text to show when it was refused. */
export type SavePick = (athleteId: string, picked: boolean) => Promise<{ error?: string }>;

/**
 * The team on screen, each change saved on its own as soon as it is made (#2098). The changes are
 * sent one at a time and in order: an athlete taken out frees the place the next one takes. A
 * refused change is undone, the ones made since stay.
 */
export function useSavedPicks({
  initial,
  save,
  failed,
}: {
  initial: PickableAthlete[];
  save: SavePick;
  /** The text shown when the save could not even be asked (no network). */
  failed: string;
}) {
  const [picks, setPicks] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(initial);
  const waiting = useRef<PickChange[]>([]);
  const busy = useRef(false);

  const show = () => setPicks(waiting.current.reduce(applyPick, saved.current));

  async function saveWaiting() {
    busy.current = true;
    setSaving(true);
    for (let next = waiting.current[0]; next; next = waiting.current[0]) {
      const refused = await save(next.athlete.athleteId, next.picked).catch((cause: unknown) => {
        reportError(cause, "national-team-pick");
        return { error: failed };
      });
      waiting.current = waiting.current.slice(1);
      if (refused.error) setError(refused.error);
      else saved.current = applyPick(saved.current, next);
      show();
    }
    busy.current = false;
    setSaving(false);
  }

  return {
    picks,
    saving,
    error,
    change(change: PickChange) {
      setError(null);
      waiting.current = [...waiting.current, change];
      show();
      if (!busy.current) void saveWaiting();
    },
  };
}
