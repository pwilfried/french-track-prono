"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { messages } from "@/app/messages.fr";
import type { ReactState } from "@/app/epreuves/[slug]/react-action";
import { REACTIONS, type Reaction } from "@/domain/reveal";

function ReactionButton({
  reaction,
  count,
  pressed,
}: {
  reaction: Reaction;
  count: number;
  pressed: boolean;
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
      className={`flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-2xl border bg-game-tile px-1 text-lg disabled:opacity-60 ${
        pressed ? "border-2 border-game-medal-gold-ink bg-game-highlight" : "border-game-edge"
      }`}
    >
      <span aria-hidden="true">{reaction}</span>
      {count > 0 && (
        <span
          aria-hidden="true"
          className="text-sm font-game font-black tabular-nums text-game-ink"
        >
          {count}
        </span>
      )}
    </button>
  );
}

/**
 * The six emoji under someone else's revealed podium: tap to react, tap mine again to remove it.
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
        className="grid grid-cols-6 gap-1.5"
      >
        {REACTIONS.map((reaction) => (
          <ReactionButton
            key={reaction}
            reaction={reaction}
            count={counts[reaction] ?? 0}
            pressed={mine === reaction}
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

/** On my own podium: only what the others said. */
export function ReactionSummary({ counts }: { counts: { reaction: Reaction; count: number }[] }) {
  if (counts.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-1.5">
      {counts.map(({ reaction, count }) => (
        <span
          key={reaction}
          className="inline-flex min-h-11 items-center gap-1 rounded-2xl bg-game-tile px-3 text-lg"
        >
          <span>{reaction}</span>
          <span className="font-game font-black tabular-nums text-game-ink">{count}</span>
        </span>
      ))}
    </p>
  );
}
