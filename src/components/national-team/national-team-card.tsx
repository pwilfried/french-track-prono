import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { ChevronRight } from "@/components/game/icons";

import { FranceSinglet } from "./france-singlet";

const text = messages.nationalTeam.card;

/** The five singlets are a drawing, not the picks: three on, two to win, all five once complete. */
const DRAWN = 5;
const DRAWN_ON = 3;

/** « Ma sélection » on the page of its competition (#2098, boards/2098 overview 1). */
export function NationalTeamCard({
  href,
  picked,
  size,
  locked,
  when,
  result,
  score,
}: {
  href: string;
  /** How many athletes the player picked, of `size`. */
  picked: number;
  size: number;
  locked: boolean;
  /** When it locks: « dimanche 1 août à 23:59 ». */
  when: string;
  /** Once the real selection is published (#2343). */
  result?: { going: number; points: number } | null;
  /** From the first French finalist on: the points so far, or in the end (#2344). */
  score?: { points: number; over: boolean } | null;
}) {
  const complete = picked >= size;
  const line = score
    ? messages.nationalTeam.summary.card(score.points, score.over)
    : result
      ? messages.nationalTeam.announcement.card(result.going, picked, result.points)
      : locked
        ? text.locked
        : picked === 0
          ? text.toDo(size, when)
          : complete
            ? text.done(when)
            : text.started(picked, size, when);
  return (
    <Link
      href={href}
      className="block overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
    >
      <span aria-hidden="true" className="flex justify-around bg-game-tartan px-2.5 pt-3.5 pb-2.5">
        {Array.from({ length: DRAWN }, (_, i) => (
          <FranceSinglet key={i} empty={!complete && i >= DRAWN_ON} size={44} />
        ))}
      </span>
      <span className="flex items-center gap-3 p-3.5">
        <span className="min-w-0 flex-1">
          <span className="block font-game text-[26px] leading-none font-black uppercase">
            {picked === 0 ? text.toDoTitle : messages.nationalTeam.title}
          </span>
          <span className="mt-1 block text-sm text-game-ink-soft">{line}</span>
        </span>
        <ChevronRight className="size-[18px] shrink-0" />
      </span>
    </Link>
  );
}
