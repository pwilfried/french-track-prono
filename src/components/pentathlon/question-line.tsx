import type { ReactNode } from "react";

/** The five lines of a pentathlon, one per question. */
export const QUESTION_LIST =
  "divide-y divide-game-edge overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge";

/** A question of the pentathlon: its number on the tartan, its text, the player's answer. */
export function QuestionLine({
  n,
  label,
  answer,
  state,
  children,
}: {
  n: number;
  label: string;
  answer: string;
  /** Where it stands, under the answer. */
  state?: string;
  /** At the end of the line: a button, or the points. */
  children?: ReactNode;
}) {
  return (
    <li className="flex min-h-16 items-center gap-3 px-3.5 py-3">
      <span
        aria-hidden="true"
        className="grid size-[34px] shrink-0 place-items-center rounded-lg bg-game-tartan font-game text-xl font-black text-white"
      >
        {n}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm break-words text-game-ink-soft">{label}</span>
        <b className="block [overflow-wrap:anywhere]">{answer}</b>
        {state && <span className="block text-sm break-words">{state}</span>}
      </span>
      {children}
    </li>
  );
}
