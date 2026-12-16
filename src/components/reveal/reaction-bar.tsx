"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { messages } from "@/app/messages.fr";
import type { ReactState } from "@/app/epreuves/[slug]/react-action";
import { ReactionPicto } from "@/components/game/reaction-picto";
import { REACTIONS, type Reaction } from "@/domain/reveal";

function ReactionButton({
  reaction,
  count,
  pressed,
  row,
}: {
  reaction: Reaction;
  count: number;
  pressed: boolean;
  row: 0 | 1;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="reaction"
      value={reaction}
      disabled={pending}
      aria-pressed={pressed}
      aria-label={messages.reactions.label(messages.reactions.names[reaction], count)}
      className={`flex min-h-[72px] min-w-11 flex-col items-center justify-center gap-0.5 border-b-[3px] border-game-card px-0.5 py-1.5 text-game-ink disabled:opacity-60 ${
        row === 0 ? "bg-game-tile" : "bg-game-edge"
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex size-9 items-center justify-center rounded-full ${
          pressed ? "bg-game-pick text-game-tab-ink" : ""
        }`}
      >
        <ReactionPicto reaction={reaction} size={26} />
      </span>
      <span
        aria-hidden="true"
        className={`text-center text-xs leading-tight ${pressed ? "font-extrabold" : "font-semibold"}`}
      >
        {messages.reactions.words[reaction]}
        {count > 0 && (
          <span className="ml-1 inline-block font-game text-[15px] font-black tabular-nums">
            {count}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * The stand under someone else's revealed podium (#1728): six athletics moments on two rows of
 * three, each drawn with its word and count; tap to react, tap mine again to remove it.
 * The group names whose podium it is, so the buttons are not all alike to a screen reader (#986).
 * The page passes its server action.
 */
export function ReactionBar({
  slug,
  predictionId,
  pseudo,
  counts,
  mine,
  react,
}: {
  slug: string;
  predictionId: string;
  pseudo: string;
  counts: Partial<Record<Reaction, number>>;
  mine: Reaction | null;
  react: (state: ReactState, data: FormData) => Promise<ReactState>;
}) {
  const [state, action] = useActionState<ReactState, FormData>(react, {});
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="predictionId" value={predictionId} />
      <input type="hidden" name="current" value={mine ?? ""} />
      <div
        role="group"
        aria-label={messages.reactions.group(pseudo)}
        className="grid grid-cols-3 overflow-hidden rounded-xl"
      >
        {REACTIONS.map((reaction, i) => (
          <ReactionButton
            key={reaction}
            reaction={reaction}
            count={counts[reaction] ?? 0}
            pressed={mine === reaction}
            row={i < 3 ? 0 : 1}
          />
        ))}
      </div>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
    </form>
  );
}

/**
 * On my own podium: only what the others said, on a stadium scoreboard (#1728), black in both
 * themes, the drawings white and the counts gold.
 */
export function ReactionSummary({ counts }: { counts: { reaction: Reaction; count: number }[] }) {
  if (counts.length === 0) return null;
  const text = messages.reactions;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] font-bold text-game-ink-soft">{text.received}</p>
      <ul
        aria-label={text.received}
        className="flex flex-wrap gap-x-[18px] gap-y-2 rounded-[10px] bg-game-finish px-3 py-2.5 text-game-lane"
      >
        {counts.map(({ reaction, count }) => (
          <li key={reaction} className="flex min-h-9 items-center gap-1.5">
            <ReactionPicto reaction={reaction} />
            <span
              aria-hidden="true"
              className="font-game text-[26px] font-black leading-none tabular-nums text-game-gold"
            >
              {count}
            </span>
            <span className="sr-only">{text.label(text.names[reaction], count)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
