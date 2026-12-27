"use client";

import { useState } from "react";

import { BidSheet } from "@/components/manager/bid-sheet";

import { managerBidAction } from "./bid-actions";
import { BidOpener } from "./bid-opener";
import { PlayFieldset } from "@/components/sanctions/suspension";

/**
 * The player's secret bid on one athlete of the catalogue (#422): « Enchérir » or « Modifier »
 * under the row opens the bid sheet over the list (#1483), so the catalogue keeps its place and
 * the amount typed is kept. With `draft`, a line of the draft of bids (#1167).
 */
export function BidForm({
  leagueId,
  athleteId,
  name,
  price,
  current,
  credits,
  draft = false,
}: {
  leagueId: string;
  athleteId: string;
  name: string;
  price: number;
  current: number | null;
  /** The most this bid can be: the credits left, with those of the current bid on the athlete. */
  credits: number;
  /** A line of the draft of bids instead of a bid (#1167). */
  draft?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <PlayFieldset>
      <BidOpener name={name} current={current} draft={draft} onOpen={() => setOpen(true)} />
      <BidSheet
        open={open}
        onClose={() => setOpen(false)}
        action={managerBidAction}
        {...{ leagueId, athleteId, name, price, current, credits, draft }}
      />
    </PlayFieldset>
  );
}
