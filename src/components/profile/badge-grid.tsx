import { messages } from "@/app/messages.fr";
import { BADGE_ICONS, BadgeMedal } from "./badge-medal";
import {
  BADGE_FAMILIES,
  FAMILY_BADGES,
  nextBadge,
  nextLevel,
  type Badge,
  type BadgeProgress,
  type FamilyBadge,
} from "@/domain/badges";
import { animalOrHare, type Animal } from "@/domain/band";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/components/game/section-title";

const text = messages.profile;
const levels = messages.badgeLevels;

const isFamily = (badge: Badge): badge is FamilyBadge =>
  (FAMILY_BADGES as readonly Badge[]).includes(badge);

/** The animal of a family badge: the one of its family. */
function animalFor(badge: FamilyBadge): Animal {
  return animalOrHare(BADGE_FAMILIES[badge][0]);
}

/** What is left to the next level: a count, or points for a family badge. */
function badgeLeft(badge: Badge, left: number): string {
  if (isFamily(badge)) return messages.format.pts(left);
  const counts = messages.badges[badge].counts;
  return `${left} ${counts.charAt(0).toLowerCase()}${counts.slice(1)}`;
}

/** « Bronze, 3 podiums parfaits », « 2 sur 5 pour le bronze », « À débloquer, 0 sur 1 ». */
function tileText(p: BadgeProgress): string {
  const b = messages.badges[p.badge];
  const next = nextLevel(p.level);
  if (p.level) {
    const count = isFamily(p.badge)
      ? messages.format.pts(p.current)
      : `${p.current} ${b.counts.charAt(0).toLowerCase()}${b.counts.slice(1)}`;
    return text.badgeHeld(levels.name[p.level], count);
  }
  return p.current > 0 && next
    ? text.badgeToNext(p.current, p.target, levels.the[next])
    : text.badgeToUnlock(p.current, p.target, isFamily(p.badge));
}

function BadgeTile({ p }: { p: BadgeProgress }) {
  const b = messages.badges[p.badge];
  const medal = isFamily(p.badge) ? { animal: animalFor(p.badge) } : { icon: BADGE_ICONS[p.badge] };
  return (
    <li
      data-earned={p.level !== null}
      data-level={p.level ?? "none"}
      className="flex min-w-0 flex-col items-center gap-1 rounded-card bg-game-card p-3 text-center ring-1 ring-game-line"
    >
      <BadgeMedal {...medal} name={b.name} level={p.level} />
      {p.level && <span className="sr-only">{text.badgeLevel(levels.name[p.level])}</span>}
      <span
        className={cn(
          "text-xs leading-tight break-words",
          p.level ? "text-game-ink-soft" : "text-game-ink-muted",
        )}
      >
        {tileText(p)}
      </span>
    </li>
  );
}

/**
 * « Badges » as bibs (#385, #768, #821): each badge with the band of its level (bronze, silver,
 * gold) or grey until won, the hare for the game badges and the animal of the family for the
 * others, what it counts this season, the next threshold, and the badge nearest to its next level.
 */
export function BadgeGrid({ progress }: { progress: BadgeProgress[] }) {
  const game = progress.filter((p) => !isFamily(p.badge));
  const family = progress.filter((p) => isFamily(p.badge));
  return (
    <section aria-labelledby="badges" className="flex flex-col gap-3">
      <NextBadge progress={progress} />
      <h2 id="badges" className={cn("mt-2", SECTION_TITLE)}>
        {text.playStyle}
      </h2>
      <ul aria-labelledby="badges" className="grid grid-cols-3 gap-2">
        {game.map((p) => (
          <BadgeTile key={p.badge} p={p} />
        ))}
      </ul>
      {family.length > 0 && (
        <>
          <h3 id="family-badges" className={cn("mt-2", SECTION_TITLE)}>
            {text.familyBadges}
          </h3>
          <ul aria-labelledby="family-badges" className="grid grid-cols-3 gap-2">
            {family.map((p) => (
              <BadgeTile key={p.badge} p={p} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** « Prochain : Fidèle, le bronze (encore 1) »: the badge at the smallest effort left (#768). */
export function nextBadgeText(progress: BadgeProgress[]): string {
  const next = nextBadge(progress);
  return next
    ? text.nextBadge(
        messages.badges[next.badge].name,
        levels.the[next.next],
        badgeLeft(next.badge, next.left),
      )
    : text.allBadges;
}

/** The badge nearest to its next level, with a gold bar of how far it is (#1489). */
function NextBadge({ progress }: { progress: BadgeProgress[] }) {
  const next = nextBadge(progress);
  const ratio = next ? Math.min(1, next.current / next.target) : 1;
  return (
    <div className="flex flex-col gap-2 rounded-card bg-game-card p-4 ring-1 ring-game-line">
      <p className="text-xs text-game-ink-soft">{text.nextBadgeTitle}</p>
      <p className="font-bold">{nextBadgeText(progress)}</p>
      {next && (
        <span aria-hidden="true" className="h-2 rounded-full bg-game-inset">
          <span
            className="block h-2 rounded-full bg-game-gold"
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </span>
      )}
    </div>
  );
}
