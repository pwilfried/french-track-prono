import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { ChevronLeft } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";

const text = messages.manager;

/**
 * The head of a Manager league page on the game direction (#1482): a chevron back, the phase and
 * the participants in a line, the name in Barlow capitals and, at its right, the white bib of the
 * player's place (« 4e sur 10, 7 pts »). Without a place yet (no standing), the bib is left out.
 */
export function LeagueHead({
  name,
  subtitle,
  back,
  place,
}: {
  name: string;
  subtitle: string;
  back: { href: string; label: string };
  place?: { rank: number; total: number; points: number } | null;
}) {
  return (
    <header className="mx-auto flex w-full max-w-md flex-col gap-1 px-4 pt-3">
      <Link
        href={back.href}
        aria-label={back.label}
        className="-ml-3 inline-flex size-11 items-center justify-center"
      >
        <ChevronLeft className="size-6" />
      </Link>
      <p className="break-words text-sm text-game-ink-soft">{subtitle}</p>
      <div className="flex items-start gap-3">
        <h1 className={`${PAGE_TITLE} min-w-0 flex-1 break-words text-[40px]`}>{name}</h1>
        {place && (
          <p
            aria-label={text.placeLabel(place.rank, place.total, place.points)}
            className="flex w-[84px] shrink-0 flex-col items-center overflow-hidden rounded-md bg-white pb-1.5 text-game-bib-ink shadow-[inset_0_-5px_0_var(--game-action)]"
          >
            <span aria-hidden="true" className="font-game text-[38px] leading-none font-black">
              {place.rank}
              <span className="text-lg">{place.rank === 1 ? "er" : "e"}</span>
            </span>
            <span aria-hidden="true" className="px-1 pb-1 text-center text-[11px] font-bold">
              {text.placeOf(place.total, place.points)}
            </span>
          </p>
        )}
      </div>
    </header>
  );
}
