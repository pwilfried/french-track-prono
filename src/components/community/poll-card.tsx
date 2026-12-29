"use client";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { pollPhase, pollResults, type Poll } from "@/domain/community";
import { cn } from "@/lib/utils";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { COMMUNITY_CARD } from "./community-tile";

/** The number of a lane: white on tartan. */
const LANE_NUMBER =
  "grid size-8 shrink-0 place-items-center rounded-md bg-game-tartan font-game text-lg font-black text-white tabular-nums";

const text = messages.community.poll;

/** What the vote sends back: the poll as it is now (with its results), or why it was refused. */
export type VoteState = { poll?: Poll; error?: ErrorCode };
export type VoteAction = (state: VoteState, data: FormData) => Promise<VoteState>;

/**
 * A poll of the admin (#673): a question and 2 to 4 answers. Before the vote, one tap on an
 * answer votes; after it, or once the poll is closed, the share of each answer, the player's own
 * marked. The results are never shown before the player takes part.
 */
export function PollCard({ poll, now, vote }: { poll: Poll; now: Date; vote: VoteAction }) {
  const [state, form] = useSafeActionState<VoteState>(vote, {});
  const shown = state.poll ?? poll;
  const phase = pollPhase(shown, now);
  const titleId = `poll-${shown.id}`;

  return (
    <article aria-labelledby={titleId} className={cn(COMMUNITY_CARD, "flex flex-col gap-3")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center rounded-full bg-game-gold px-2.5 py-1 text-xs font-bold text-game-night">
          {text.label}
        </span>
        <span className="text-xs text-game-ink-soft">
          {phase === "closed" ? text.closed : text.closesAt(shown.closesAt)}
        </span>
      </div>
      <h3 id={titleId} className="leading-tight font-bold break-words text-game-ink">
        {shown.question}
      </h3>
      {phase === "open" ? (
        <form {...form} className="flex flex-col gap-2">
          <input type="hidden" name="poll" value={shown.id} />
          <p className="text-xs text-game-ink-soft">{text.choose}</p>
          {shown.options.map((option, i) => (
            <SubmitButton
              key={option}
              intent={String(i)}
              pendingLabel={text.voting}
              variant="outline"
              className="h-auto min-h-11 w-full justify-start gap-3 rounded-xl border-game-edge-strong bg-game-tile py-2 whitespace-normal text-game-ink text-left break-words hover:bg-game-highlight focus-visible:ring-4 focus-visible:ring-game-gold"
            >
              <span aria-hidden className={LANE_NUMBER}>
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">{option}</span>
            </SubmitButton>
          ))}
        </form>
      ) : (
        <Results poll={shown} />
      )}
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.poll && phase !== "open" && (
        <p role="status" className="text-sm font-semibold text-game-win-text">
          {text.voted}
        </p>
      )}
    </article>
  );
}

function Results({ poll }: { poll: Poll }) {
  const { total, answers } = pollResults(poll.votes ?? poll.options.map(() => 0));
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {poll.options.map((option, i) => {
          const mine = poll.myChoice === i;
          const { percent } = answers[i];
          return (
            <li
              key={option}
              aria-label={text.result(option, percent, mine)}
              className={cn(
                "relative overflow-hidden rounded-xl border px-3 py-2 text-game-ink",
                mine ? "border-2 border-game-medal-gold-ink font-bold" : "border-game-edge",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "absolute inset-y-0 left-0 motion-safe:transition-[width] motion-safe:duration-300",
                  mine ? "bg-game-gold/40" : "bg-game-tartan/30",
                )}
                style={{ width: `${percent}%` }}
              />
              <span className="relative flex items-center gap-3">
                <span aria-hidden className={LANE_NUMBER}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 break-words">
                  {option}
                  {mine && (
                    <span className="ml-2 text-xs font-bold text-game-gold-text">
                      {text.myVote}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-game text-xl font-black tabular-nums">
                  {text.percent(percent)}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs tabular-nums text-game-ink-soft">{text.votes(total)}</p>
    </div>
  );
}
