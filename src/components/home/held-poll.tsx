"use client";

import { useState, type ReactNode } from "react";

import { PollCard, type VoteAction } from "@/components/community/poll-card";
import type { Poll } from "@/domain/community";

/**
 * The poll of the home card stays where the player is once they vote (#1451): the vote draws the
 * home again, where the card moves on to something else, but the poll, its results and the thanks
 * are kept until the next visit. `children`: the card to show when there is no poll to hold.
 */
export function HeldPoll({
  poll,
  now,
  vote,
  children,
}: {
  poll: Poll | undefined;
  now: Date;
  vote: VoteAction;
  children: ReactNode;
}) {
  const [held, setHeld] = useState(poll);
  if (poll && poll.id !== held?.id) setHeld(poll);
  return held ? <PollCard key={held.id} poll={held} now={now} vote={vote} /> : children;
}
