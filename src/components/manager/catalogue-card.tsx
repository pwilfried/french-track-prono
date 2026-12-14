import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { Singlet } from "@/components/game/singlet";
import { ChipStatus } from "@/components/ui/chip-status";
import { animalOrHare } from "@/domain/band";
import type { CatalogueAthlete } from "@/domain/manager-catalogue";
import { cn } from "@/lib/utils";

const text = messages.catalogue;

/**
 * One athlete of the mercato catalogue, a row of the catalogue list (#1483): singlet, country code before the name in capitals, price (or
 * « Recruté »), who, which event, PB and SB. `children` goes at the bottom: the
 * player's bid while the mercato is open (#422). With `href`, the name opens the athlete's page
 * (#679).
 */
export function CatalogueCard({
  athlete,
  href,
  children,
}: {
  athlete: CatalogueAthlete;
  href?: string;
  children?: React.ReactNode;
}) {
  const { name, countryCode, discipline, sex, pb, sb, price, available } = athlete;
  return (
    <article
      aria-label={name}
      className="flex h-full flex-col gap-2 border-b border-border px-1 py-3"
    >
      <div className={cn("flex items-center gap-3", !available && "opacity-60")}>
        <Singlet country={countryCode} size={36} />
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-game text-lg leading-tight font-black uppercase">
            <span aria-hidden className="mr-1.5 text-muted-foreground">
              {countryCode}
            </span>
            <span className="sr-only">{countryCode}, </span>
            {href ? (
              <Link
                href={href}
                className="inline-flex min-h-11 items-center underline underline-offset-2"
              >
                {name}
              </Link>
            ) : (
              name
            )}
          </h3>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Animal kind={animalOrHare(athlete.family)} className="size-5" />
              {discipline} {text.sexShort[sex]}
            </span>
            <dl className="flex gap-2">
              {[
                [text.pb, pb],
                [text.sb, sb],
              ].map(([label, mark]) => (
                <div key={label} className="flex gap-1">
                  <dt className="font-bold">{label}</dt>
                  <dd className="font-game font-bold tabular-nums">{mark ?? text.noMark}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        {available ? (
          <ChipStatus tone="gold" className="shrink-0 font-game text-base font-black">
            <span aria-hidden>{text.price(price)}</span>
            <span className="sr-only">{text.priceLabel(price)}</span>
          </ChipStatus>
        ) : (
          <ChipStatus className="shrink-0">{text.taken}</ChipStatus>
        )}
      </div>
      {children && <div>{children}</div>}
    </article>
  );
}
