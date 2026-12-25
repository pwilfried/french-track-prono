import type { PentathlonQuestion } from "@/domain/pentathlon";

import { messages } from "../../../../messages.fr";

const text = messages.adminPentathlon;

/** The points of a question, as the admin and the players read them (« 1 000 »). */
export const pentathlonPoints = (n: number) =>
  Number.isFinite(n) ? n.toLocaleString("fr-FR") : "0";

/** The line under a folded question: its type and what goes with it. */
export function questionSummary(q: PentathlonQuestion): string {
  if (q.answerType === "number") return text.summary.number(pentathlonPoints(q.pointsPerGap ?? 0));
  if (q.answerType === "choice") return text.summary.choice((q.choices ?? []).length);
  return text.summary[q.answerType] ?? "";
}
