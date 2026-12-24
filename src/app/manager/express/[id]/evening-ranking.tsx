import Link from "next/link";

import type { ExpressRankingView } from "@/application/manager-express-team";
import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { ViewTabs, tabPanelProps } from "@/components/ui/view-tabs";
import { EXPRESS_PLACE_POINTS } from "@/domain/manager-express-score";
import { cn } from "@/lib/utils";

import { ShareEvening } from "./share-evening";

const t = messages.managerExpressPlay;

/** How many lines show at first, and how many more each « Voir plus » adds. */
export const RANKING_PAGE = 20;

/**
 * The ranking of a locked evening (#2041, boards/2039 views 6 and 7): « Tous » or « Mes ligues »
 * (players who share a predictions league with me). At equal points, fewer credits go ahead; the
 * lines the credits split say them. A long ranking is cut, my line always shows.
 */
export function EveningRanking({
  view,
  leagues,
  shown,
  self,
}: {
  view: ExpressRankingView;
  leagues: boolean;
  shown: number;
  self: string;
}) {
  const selected = leagues ? "ligues" : "tous";
  const tabs = [
    { id: "tous", label: t.views.all, href: self },
    { id: "ligues", label: t.views.leagues, href: `${self}?vue=ligues` },
  ];
  const others = view.lines.filter((l) => l.userId !== view.me?.userId);
  const lines = view.lines.slice(0, shown);
  const meHidden = view.me !== null && !lines.includes(view.me);
  const more = view.lines.length > shown;
  const moreHref = `${self}?${leagues ? "vue=ligues&" : ""}voir=${shown + RANKING_PAGE}`;

  return (
    <section aria-labelledby="classement-soiree" className="flex flex-col gap-3">
      <h2 id="classement-soiree" className={`${PAGE_TITLE} text-[26px]`}>
        {t.rankingTitle}
      </h2>
      <ViewTabs
        label={t.viewsLabel}
        tabs={tabs}
        selected={selected}
        idPrefix="vue"
        panelId="classement-vue"
        tone="game"
      />
      <div
        id="classement-vue"
        {...tabPanelProps(2, "vue", selected)}
        className="flex flex-col gap-3"
      >
        {leagues && !view.hasLeague ? (
          <div className="flex flex-col gap-3">
            <p className="rounded-2xl border border-game-line bg-game-card p-4">{t.noLeague}</p>
            <Link href="/ligues" className={GAME_OUTLINE_BUTTON}>
              {t.toLeagues}
            </Link>
          </div>
        ) : leagues && others.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="rounded-2xl border border-game-line bg-game-card p-4">
              {t.aloneInLeagues}
            </p>
            <ShareEvening path={self} />
          </div>
        ) : view.lines.length === 0 ? (
          <p className="rounded-2xl border border-game-line bg-game-card p-4">{t.noTeams}</p>
        ) : (
          <>
            <ol className="divide-y divide-game-line overflow-hidden rounded-2xl bg-game-card">
              {lines.map((l) => (
                <Line key={l.userId} line={l} me={l.userId === view.me?.userId} />
              ))}
              {meHidden && view.me && <Line line={view.me} me />}
            </ol>
            {more && (
              <Link href={moreHref} scroll={false} className={GAME_OUTLINE_BUTTON}>
                {t.seeMore}
              </Link>
            )}
          </>
        )}
      </div>
      <p className="text-sm text-game-ink-soft">
        {t.scale(...EXPRESS_PLACE_POINTS)} {t.tiebreak}
      </p>
    </section>
  );
}

function Line({ line, me }: { line: ExpressRankingView["lines"][number]; me: boolean }) {
  return (
    <li
      aria-current={me ? "true" : undefined}
      className={cn("flex items-center gap-3 px-4 py-3", me && "bg-game-highlight")}
    >
      <span className="sr-only">{t.rankLabel(line.rank)}</span>
      <Bib number={String(line.rank)} tone={me ? "me" : line.rank === 1 ? "gold" : "plain"} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold">{me ? t.me : line.pseudo}</span>
        {line.showSpent && (
          <span className="text-sm text-game-ink-soft">{t.rankingCredits(line.spent)}</span>
        )}
      </span>
      <span className="font-game text-2xl font-black whitespace-nowrap tabular-nums">
        {t.rankingPoints(line.points)}
      </span>
    </li>
  );
}
