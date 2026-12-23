import Link from "next/link";
import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { PlacedSpot, StadiumMap } from "@/components/manager/stadium";
import type { Animal as AnimalName } from "@/domain/band";
import type { DisciplineFamily } from "@/domain/discipline";
import { lineupPlaces } from "@/domain/manager-lineup";
import { cn } from "@/lib/utils";

const text = messages.visitorTeaser;

/**
 * A tab a visitor cannot use yet (#934), game direction (#2101): what it is in one sentence, an
 * example of it, then « Jouer gratuitement », back to the tab once signed in.
 */
export function VisitorTeaser({
  title,
  intro,
  back,
  children,
}: {
  title: string;
  intro: string;
  /** The tab, where the sign-in brings the player back (an internal path). */
  back: string;
  /** The example, made up and with nothing to tap: never a real player. */
  children: ReactNode;
}) {
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        <header className="flex flex-col gap-2">
          <h1 className={`${PAGE_TITLE} text-[40px]`}>{title}</h1>
          <p className="text-[15px] leading-snug text-game-ink-soft">{intro}</p>
        </header>
        {children}
        <div className="flex flex-col gap-2.5">
          <Link
            href={`/connexion?next=${encodeURIComponent(back)}`}
            className={`${GAME_ACTION_BUTTON} font-game uppercase`}
          >
            {text.play}
          </Link>
          <p className="text-center text-[13px] text-game-ink-soft">{messages.visitorHome.free}</p>
        </div>
      </div>
    </main>
  );
}

/**
 * A friends' league ranking, made up (players named after the animals of the band), on the
 * visitor's home and on the Leagues tab, with what is at stake on the tab (`withNote`).
 */
export function LeaguesDemo({ withNote = false }: { withNote?: boolean }) {
  const demo = text.leagues;
  return (
    <figure
      aria-labelledby="leagues-demo-title"
      className="overflow-hidden rounded-2xl border border-game-edge bg-game-card text-game-ink"
    >
      <figcaption className="flex items-baseline justify-between gap-2 border-b border-game-edge px-3.5 py-3">
        <span
          id="leagues-demo-title"
          className="font-game text-xl font-black uppercase leading-none"
        >
          {demo.demoTitle}
        </span>
        <span className="shrink-0 text-xs text-game-ink-soft">{text.demo}</span>
      </figcaption>
      <ol>
        {demo.demoRows.map((row, i) => (
          <li
            key={row.pseudo}
            className={cn(
              "flex min-h-14 items-center gap-3 border-b border-game-edge px-3.5 last:border-b-0",
              "me" in row && row.me && "bg-game-inset",
            )}
          >
            <span className="w-9 shrink-0 font-game text-xl font-black">
              {messages.leagues.rank(i + 1)}
            </span>
            <Animal kind={row.animal as AnimalName} />
            <span className="min-w-0 flex-1 break-words font-bold">{row.pseudo}</span>
            <span className="shrink-0 font-game text-2xl font-black tabular-nums">
              {row.points}
              <span className="sr-only"> {messages.format.ptsUnit(row.points)}</span>
            </span>
          </li>
        ))}
      </ol>
      {withNote && (
        <p className="border-t border-game-edge px-3.5 py-3 text-sm">
          <strong>{demo.demoLead}</strong> {demo.demoLeft}
        </p>
      )}
    </figure>
  );
}

/** The Manager stadium of #2099 with a made-up team, then a made-up won matchday. */
export function ManagerDemo() {
  const demo = text.manager;
  const places = lineupPlaces({ families: 3, perFamily: 2 });
  return (
    <figure aria-labelledby="manager-demo-title" className="flex flex-col gap-3">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span id="manager-demo-title" className={`${PAGE_TITLE} text-2xl`}>
          {demo.teamTitle}
        </span>
        <span className="shrink-0 text-xs text-game-ink-soft">{text.demo}</span>
      </figcaption>
      <div className="-mx-4">
        <StadiumMap
          label={demo.teamTitle}
          places={places}
          spots={demo.demoAthletes.map((athlete) => (
            <PlacedSpot
              key={athlete.name}
              label={`${athlete.name}, ${athlete.discipline}, ${messages.format.pts(athlete.points)}`}
              points={athlete.points}
              won={athlete.won}
              athlete={{
                name: athlete.name,
                discipline: athlete.discipline,
                family: athlete.family as DisciplineFamily,
                countryCode: athlete.country,
              }}
            />
          ))}
        />
      </div>
      <p className="flex items-center justify-between gap-3 rounded-2xl border border-game-edge bg-game-card p-4">
        <span className="flex min-w-0 flex-col">
          <span className="font-bold">{demo.demoResult}</span>
          <span className="text-sm text-game-ink-soft">{demo.demoRound}</span>
        </span>
        <span className="shrink-0 font-game text-2xl font-black tabular-nums">
          {demo.demoScore}
        </span>
      </p>
    </figure>
  );
}
