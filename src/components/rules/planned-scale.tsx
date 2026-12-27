import { messages } from "@/app/messages.fr";
import type { ScaleChange } from "@/domain/scale";

/** « Comment jouer »: a change of the scale told before it starts (#1310), on the page of its game. */
export function PlannedScale({
  planned,
}: {
  planned: { from: string | null; changes: ScaleChange[] } | null;
}) {
  return (
    planned && (
      <p className="rounded-card border-2 border-game-gold-stroke bg-card p-4 [overflow-wrap:anywhere]">
        {messages.scale.planned(planned.from, planned.changes)}
      </p>
    )
  );
}
