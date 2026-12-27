import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import type { Animal } from "@/domain/band";
import { cn } from "@/lib/utils";

import { ProfileHelp } from "./profile-help";
import { ShareSeasonCard } from "./share-season-card";

const text = messages.profile.card;

/**
 * The athlete card under the player's bust (#1138, #2582): the pseudo, the animal of their season
 * and its family, the club, then the season points and the rank as two tiles and the two actions.
 * With no computed event yet (`figures` null) the tiles and the share button give way to the
 * outfit button alone; a new player reads how the next animal is won instead of a family.
 */
export function AthleteCard({
  pseudo,
  animal,
  club,
  figures,
  newPlayer = false,
}: {
  pseudo: string;
  animal: Animal | null;
  /** The club, only when it is validated. */
  club: string | null;
  figures: { points: number; rank: number | null; players: number } | null;
  /** No computed event yet, and still the hare. */
  newPlayer?: boolean;
}) {
  return (
    <section
      aria-labelledby="me"
      className="relative -mt-5 flex flex-col gap-3 rounded-[20px] bg-game-card px-4 pt-4 pb-3 text-center text-game-ink ring-1 ring-game-line"
    >
      <p
        id="me"
        className="font-game text-[34px] leading-none font-black uppercase [overflow-wrap:anywhere]"
      >
        {pseudo}
      </p>
      {!newPlayer && (
        <p className="font-bold text-game-gold-text">
          {animal
            ? `${messages.band.animals[animal]}, ${messages.band.families[animal].toLowerCase()}`
            : messages.band.noAnimal}
        </p>
      )}
      {club && <p className="text-sm text-game-ink-soft [overflow-wrap:anywhere]">{club}</p>}
      {newPlayer && <p className="text-game-ink-soft">{text.newPlayer}</p>}
      {figures && (
        <dl className="grid grid-cols-2 gap-2 text-left">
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
      <div className={cn("grid items-start gap-2", figures ? "grid-cols-2" : "grid-cols-1")}>
        {/* The outfit is changed on the profile form until « Ma tenue » (#2581) is there. */}
        <Link href="/profil/modifier" className={cn(GAME_OUTLINE_BUTTON, "px-2 text-sm")}>
          {text.outfit}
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
