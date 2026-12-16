import Link from "next/link";
import type { ReactNode } from "react";

import { ChevronLeft } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";

/** Header of the league pages, on the cream page: back link, title, subtitle. */
export function LeagueHero({
  title,
  subtitle,
  back,
  icon,
  action,
  tone = "classic",
}: {
  title: string;
  subtitle?: string;
  back?: { href: string; label: string };
  /** Emoji in a rounded square left of the title (board 05: 🏆 for a league). */
  icon?: string;
  /** A small button at the top right, e.g. « Inviter » (#552). */
  action?: ReactNode;
  /** `game`: the Jeu direction (#1625), on the night page: pale back link, Barlow capitals, no emoji. */
  tone?: "classic" | "game";
}) {
  if (tone === "game") {
    return (
      <header className="border-b border-game-edge px-4 pb-4 pt-2">
        <div className="mx-auto max-w-md">
          {back && (
            <Link
              href={back.href}
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-game-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
            >
              <ChevronLeft className="size-5" />
              {back.label}
            </Link>
          )}
          <div className="mt-1 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className={`${PAGE_TITLE} break-words`}>{title}</h1>
              {subtitle && <p className="mt-2 break-words text-game-ink-soft">{subtitle}</p>}
            </div>
            {action && <div className="shrink-0 self-start">{action}</div>}
          </div>
        </div>
      </header>
    );
  }
  return (
    <header className="px-4 pb-2 pt-4">
      <div className="mx-auto max-w-md">
        {back && (
          <Link
            href={back.href}
            className="inline-flex min-h-11 items-center font-semibold text-brand dark:text-secondary"
          >
            ‹ {back.label}
          </Link>
        )}
        <div className="mt-1 flex items-center gap-3">
          {icon && (
            <span
              aria-hidden="true"
              className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gold-soft text-2xl"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-3xl font-extrabold leading-none">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1 break-words text-sm text-muted-foreground">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0 self-start">{action}</div>}
        </div>
      </div>
    </header>
  );
}
