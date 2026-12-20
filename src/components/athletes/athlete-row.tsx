import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { Singlet } from "@/components/game/singlet";
import { isRare, isRegular, participationRate, type AthleteListItem } from "@/domain/athlete-list";
import { animalOrHare } from "@/domain/band";
import type { CountedLevel } from "@/domain/race-history";
import { cn } from "@/lib/utils";

const text = messages.athleteRow;

/** « 100 m hommes », or the sex alone when the athlete has no main discipline yet. */
export function athleteEvent(discipline: string | null, gender: AthleteListItem["gender"]) {
  return discipline ? messages.events.name(discipline, gender) : messages.events.gender[gender];
}

/**
 * One athlete of a list (#1345, mockup `LigneAthlete` of 19 Dec. 2026), meant for the Athletes view
 * and the mercato (#1266): singlet, country code and name in capitals, animal and event, record and
 * season best, « Régulier / Régulière » from 50 %; on the right the price in a gold pill and the
 * participation (copper below 25 %), in the level chosen if any. The whole row opens the page.
 */
export function AthleteRow({
  athlete,
  href,
  level = null,
  season,
  taken = false,
}: {
  athlete: AthleteListItem;
  href: string;
  /** The level the participation is read in; null: every classed competition. */
  level?: CountedLevel | null;
  /** « 2025-26 »: the season the participation is read in. */
  season: string;
  /** Already in a team of the league (mercato catalogue): « Recruté » replaces the price. */
  taken?: boolean;
}) {
  const { name, countryCode, gender, pb, sb, price } = athlete;
  const rate = participationRate(athlete.races, athlete.scheduled);
  const event = athleteEvent(athlete.discipline, gender);
  const levelWord = text.rateOf[level ?? "all"];
  return (
    <Link
      href={href}
      aria-label={text.label({
        country: countryCode,
        name,
        event,
        price,
        rate,
        level: level ? `en ${levelWord}` : "toutes compétitions",
        season,
        pb,
        sb,
      })}
      className={cn(
        "flex min-h-[84px] items-center gap-3 border-t border-game-line px-4 py-3 text-game-ink",
        taken && "opacity-60",
      )}
    >
      <Singlet country={countryCode} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-game text-xl leading-tight font-extrabold uppercase">
          <span className="mr-1 text-game-ink-soft">{countryCode}</span>
          {name}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-game-ink-soft">
          <Animal kind={animalOrHare(athlete.family)} className="size-[18px]" />
          <span className="truncate">{event}</span>
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-game-ink-soft">
          <span>
            <span aria-hidden="true">{text.pb}</span>{" "}
            <span className="font-game text-[15px] font-bold text-game-ink tabular-nums">
              {pb ?? text.notYet}
            </span>
          </span>
          <span>
            <span aria-hidden="true">{text.sb}</span>{" "}
            <span className="font-game text-[15px] font-bold text-game-ink tabular-nums">
              {sb ?? text.notYet}
            </span>
          </span>
          {isRegular(rate) && (
            <span className="inline-flex h-[22px] items-center rounded-full px-2 font-bold text-game-ink ring-1 ring-game-ink ring-inset">
              {text.regular(gender)}
            </span>
          )}
        </span>
      </span>
      <span className="flex max-w-[104px] shrink-0 flex-col items-end gap-1.5 text-right">
        <span className="flex h-[30px] min-w-14 items-center justify-center rounded-full bg-game-gold px-2 font-game text-lg font-extrabold text-game-night tabular-nums">
          {taken ? messages.catalogue.taken : text.price(price)}
        </span>
        <span
          className={cn(
            "text-[11px] leading-tight font-semibold",
            isRare(rate) ? "text-game-copper-text" : "text-game-ink-soft",
          )}
        >
          {rate === null ? (
            text.noRate
          ) : (
            <>
              <span className="font-game text-[15px] font-extrabold tabular-nums">
                {text.rate(rate)}
              </span>{" "}
              {levelWord}
            </>
          )}
        </span>
      </span>
    </Link>
  );
}
