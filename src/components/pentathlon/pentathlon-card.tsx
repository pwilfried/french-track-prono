import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { ChevronRight } from "@/components/game/icons";
import { PENTATHLON_SIZE } from "@/domain/pentathlon";

const text = messages.pentathlon;

/** The pentathlon on the page of its competition (#1833, boards/1833 overview 1). */
export function PentathlonCard({
  href,
  answered,
  locked,
  over = false,
  when,
}: {
  href: string;
  /** How many of the five questions the player answered. */
  answered: number;
  locked: boolean;
  /** The final ranking is computed (#2341). */
  over?: boolean;
  /** When it locks: « samedi à 20:30 ». */
  when: string;
}) {
  const line = over
    ? text.card.over
    : locked
      ? text.card.locked
      : answered === 0
        ? text.card.toDo(when)
        : answered < PENTATHLON_SIZE
          ? text.card.started(answered, when)
          : text.card.done(when);
  return (
    <Link
      href={href}
      className="block overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
    >
      <span
        aria-hidden="true"
        className="grid auto-cols-fr grid-flow-col divide-x-2 divide-white/55 bg-game-tartan text-white"
      >
        {Array.from({ length: PENTATHLON_SIZE }, (_, i) => (
          <span key={i} className="grid h-11 place-items-center font-game text-2xl font-black">
            {i + 1}
          </span>
        ))}
      </span>
      <span className="flex items-center gap-3 p-3.5">
        <Animal kind="renard" className="size-13" />
        <span className="min-w-0 flex-1">
          <span className="block font-game text-[26px] leading-none font-black uppercase">
            {text.title}
          </span>
          <span className="mt-1 block text-sm text-game-ink-soft">{line}</span>
        </span>
        <ChevronRight className="size-[18px] shrink-0" />
      </span>
    </Link>
  );
}
