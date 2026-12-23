import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { ChevronRight } from "@/components/game/icons";
import { animalOrHare } from "@/domain/band";
import type { PersonalBest } from "@/domain/personal-best";

const text = messages.personalBests;

/**
 * « Mes PB » on « Mon profil » (#1828): how many disciplines have a PB and the latest one, with
 * the animal of its family; before the first final, what makes a PB.
 */
export function PersonalBestEntry({
  count,
  latest,
}: {
  count: number;
  latest: PersonalBest | null;
}) {
  return (
    <Link
      href="/profil/pb"
      className="flex min-h-16 items-center gap-3 rounded-card bg-game-card px-4 py-3 ring-1 ring-game-line focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
    >
      <Animal kind={animalOrHare(latest?.family)} className="size-12 rounded-full bg-game-cream" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold">{text.entry}</span>
        <span className="text-sm text-game-ink-soft [overflow-wrap:anywhere]">
          {latest ? text.entrySummary(count, latest.discipline) : text.entryEmpty}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0" />
    </Link>
  );
}
