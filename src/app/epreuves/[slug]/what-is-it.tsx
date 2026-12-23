import { DisciplineSheetButton } from "@/components/events/discipline-sheet";
import type { DisciplineFamily } from "@/domain/discipline";
import { diagramOf } from "@/domain/discipline-sheet";
import type { EventSummary } from "@/domain/event";

import { disciplineSheetAction } from "./discipline-sheet-action";

/**
 * « C'est quoi ? » for an event (#1352): offered for a discipline that has its drawing (the 36 of
 * the base), or when `hasSheet` says it has texts; the sheet is read when it opens.
 */
export function WhatIsIt({
  event,
  family,
  hasSheet = false,
  className,
}: {
  event: Pick<EventSummary, "slug" | "discipline" | "gender">;
  family?: DisciplineFamily | null;
  hasSheet?: boolean;
  className?: string;
}) {
  if (!hasSheet && !diagramOf(event.discipline, event.gender)) return null;
  return (
    <DisciplineSheetButton
      discipline={event.discipline}
      gender={event.gender}
      family={family}
      load={disciplineSheetAction.bind(null, event.slug)}
      className={className}
    />
  );
}
