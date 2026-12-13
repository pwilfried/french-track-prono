import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import type { Animal as AnimalName } from "@/domain/band";
import type { Bib as BibValue } from "@/domain/bib";
import { cn } from "@/lib/utils";

import { Bib } from "@/components/game/bib";
import { ProfileHelp } from "./profile-help";
import { ShareSeasonCard } from "./share-season-card";

const text = messages.profile.card;

/**
 * The athlete card at the top of the profile (#1138): the animal, the bib (a link to the edit
 * page) and the pseudo, the animal and its family, the club, then the season points and the rank
 * as two tiles and the two actions. With no computed event yet (`figures` null) the tiles and the
 * share button give way to the edit button alone.
 */
export function AthleteCard({
  pseudo,
  bib,
  animal,
  club,
  since,
  figures,
}: {
  pseudo: string;
  bib: BibValue;
  animal: AnimalName | null;
  /** The club, only when it is validated. */
  club: string | null;
  since: string;
  figures: { points: number; rank: number | null; players: number } | null;
}) {
  return (
    <section
      aria-labelledby="me"
      className="flex flex-col gap-4 overflow-hidden rounded-[20px] border-t-[6px] border-game-tartan bg-game-card p-4 text-game-ink ring-1 ring-game-line"
    >
      <div className="flex items-center gap-4">
        <Animal
          kind={animal ?? "locked"}
          size="large"
          label
          className="size-[76px] shrink-0 rounded-full bg-game-inset"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p id="me" className="flex min-w-0 flex-col items-start gap-1">
            <Link
              href="/profil/modifier"
              aria-label={text.editBib}
              className="-m-2 inline-flex min-h-11 shrink-0 items-center p-2"
            >
              <Bib number={String(bib.number)} band={bib.color} size="md" />
            </Link>
            <span className="min-w-0 break-words font-game text-2xl leading-none font-black">
              {pseudo}
            </span>
          </p>
          <p className="font-semibold text-game-gold-text">
            {animal
              ? `${messages.band.animals[animal]}, ${messages.band.families[animal].toLowerCase()}`
              : messages.band.noAnimal}
          </p>
        </div>
      </div>
      <p className="text-sm text-game-ink-soft [overflow-wrap:anywhere]">
        {text.since(club, since)}
      </p>
      {figures && (
        <dl className="grid grid-cols-2 gap-2">
          <Tile gold>
            <dt className="text-xs font-semibold text-game-night dark:font-normal dark:text-game-ink-soft">
              {text.points}
            </dt>
            <dd className="font-game text-4xl leading-none font-black text-game-night tabular-nums dark:text-game-gold">
              {figures.points}
            </dd>
          </Tile>
          <Tile>
            <dt className="text-xs text-game-ink-soft">
              {figures.rank ? text.outOf(figures.players) : text.notRanked}
            </dt>
            {figures.rank && (
              <dd className="font-game text-4xl leading-none font-black tabular-nums">
                {text.rank(figures.rank)}
              </dd>
            )}
          </Tile>
        </dl>
      )}
      <div className={cn("grid gap-3", figures ? "grid-cols-2" : "grid-cols-1")}>
        <Link
          href="/profil/modifier"
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-game-ink-muted/50 px-3 text-center font-bold text-game-ink focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
        >
          {text.edit}
        </Link>
        {figures && <ShareSeasonCard />}
      </div>
      <ProfileHelp className="self-center" />
    </section>
  );
}

/** A figure of the card; the points one in gold in the light theme, gold figure at night (#1546). */
function Tile({ gold = false, children }: { gold?: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-xl p-3",
        gold ? "bg-game-gold dark:bg-game-inset" : "bg-game-inset",
      )}
    >
      {children}
    </div>
  );
}
