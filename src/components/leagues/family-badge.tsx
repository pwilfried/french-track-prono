import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { LEAGUE_FAMILIES, leagueFamilyAnimal, type LeagueFamily } from "@/domain/league-families";
import { cn } from "@/lib/utils";

const text = messages.leagues;

/**
 * « Sprint · Haies » (#613): the families a league is limited to, on its card and its page.
 * Nothing for a league on all events.
 */
export function FamilyBadge({
  families,
  className,
}: {
  families: LeagueFamily[];
  className?: string;
}) {
  const names = LEAGUE_FAMILIES.filter((f) => families.includes(f)).map((f) => text.family[f]);
  if (names.length === 0) return null;
  return (
    <span
      aria-label={text.familiesBadgeLabel(names)}
      className={cn(
        "inline-flex max-w-full items-center rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold break-words text-brand-ink",
        className,
      )}
    >
      {text.familiesBadge(names)}
    </span>
  );
}

/** The distinct animals of the families of a league, in the order of the creation screen. */
export function familyAnimals(families: LeagueFamily[]) {
  const animals = LEAGUE_FAMILIES.filter((f) => families.includes(f)).map(leagueFamilyAnimal);
  return [...new Set(animals)].filter((a) => a !== null);
}

/** The animals of the families of a league (#1616), decorative: their names sit next to them. */
export function FamilyAnimals({
  families,
  size = "size-[22px]",
}: {
  families: LeagueFamily[];
  size?: string;
}) {
  const animals = familyAnimals(families);
  if (animals.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {animals.map((animal) => (
        <Animal key={animal} kind={animal} className={size} />
      ))}
    </span>
  );
}

/** « Sprint, Haies »: the names of the families, for the line next to the animals. */
export function familyNames(families: LeagueFamily[]): string {
  return text.familiesList(
    LEAGUE_FAMILIES.filter((f) => families.includes(f)).map((f) => text.family[f]),
  );
}
