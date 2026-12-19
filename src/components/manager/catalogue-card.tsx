import { AthleteRow } from "@/components/athletes/athlete-row";
import type { CatalogueAthlete } from "@/domain/manager-catalogue";

/**
 * One athlete of the mercato catalogue (#1266, mockup of 19 Dec. 2026): the common `AthleteRow` of
 * the Athletes view (singlet, event, PB and SB, « Régulier » tag, price and participation, or
 * « Recruté »), then `children` at the bottom: the player's bid while the mercato is open (#422).
 * The row opens the athlete's page.
 */
export function CatalogueCard({
  athlete,
  href,
  season,
  children,
}: {
  athlete: CatalogueAthlete;
  href: string;
  /** « 2025-26 »: the season the participation is read in. */
  season: string;
  children?: React.ReactNode;
}) {
  return (
    <article aria-label={athlete.name} className="flex h-full flex-col">
      <AthleteRow
        athlete={{
          athleteId: athlete.athleteId,
          slug: athlete.slug,
          name: athlete.name,
          countryCode: athlete.countryCode,
          gender: athlete.sex,
          discipline: athlete.discipline,
          family: athlete.family,
          pb: athlete.pb,
          sb: athlete.sb,
          price: athlete.price,
          races: athlete.races,
          scheduled: athlete.scheduled,
        }}
        href={href}
        season={season}
        taken={!athlete.available}
      />
      {children && <div className="px-4 pb-3">{children}</div>}
    </article>
  );
}
