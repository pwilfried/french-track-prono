import Link from "next/link";

import type { ExpressRankingView, ExpressScoredPick } from "@/application/manager-express-team";
import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ChevronDown, ChevronUp } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { ViewTabs, tabPanelProps } from "@/components/ui/view-tabs";
import { EXPRESS_PLACE_POINTS } from "@/domain/manager-express-score";
import { cn } from "@/lib/utils";

import { ScoredTeam } from "./scored-team";
import { ShareEvening } from "./share-evening";

const t = messages.managerExpressPlay;

/** How many lines show at first, and how many more each « Voir plus » adds. */
export const RANKING_PAGE = 20;

/** The team of a player of my leagues opened under their line; null: not readable. */
export type OpenedTeam = { userId: string; scored: ExpressScoredPick[] | null };

/**
 * The ranking of a locked evening (#2041, boards/2039 views 6 and 7): « Tous » or « Mes ligues »
 * (players who share a predictions league with me). At equal points, fewer credits go ahead; the
 * lines the credits split say them. A long ranking is cut, my line always shows. In « Mes ligues »,
 * a player's line opens their team under it (`?joueur=`), with the rules of #2040.
 */
export function EveningRanking({
  view,
  leagues,
  opened,
  shown,
  self,
}: {
  view: ExpressRankingView;
  leagues: boolean;
  opened: OpenedTeam | null;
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
  const query = (more: Record<string, string>) =>
    `${self}?${new URLSearchParams({
      ...(leagues ? { vue: "ligues" } : {}),
      ...(shown > RANKING_PAGE ? { voir: String(shown) } : {}),
      ...more,
    })}`;
  const moreHref = query({ voir: String(shown + RANKING_PAGE) });
  // A line of « Mes ligues » opens (or closes) that player's team, the rest of the view kept.
  const toggle = (userId: string) =>
    leagues ? query(opened?.userId === userId ? {} : { joueur: userId }) : undefined;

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
              {lines.map((l) => {
                const me = l.userId === view.me?.userId;
                return (
                  <Line
                    key={l.userId}
                    line={l}
                    me={me}
                    href={me ? undefined : toggle(l.userId)}
                    opened={opened?.userId === l.userId ? opened : null}
                  />
                );
              })}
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

function Line({
  line,
  me,
  href,
  opened,
}: {
  line: ExpressRankingView["lines"][number];
  me: boolean;
  /** In « Mes ligues »: the link that opens or closes the player's team. */
  href?: string;
  opened?: OpenedTeam | null;
}) {
  const content = (
    <>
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
    </>
  );
  const row = "flex min-h-11 items-center gap-3 px-4 py-3";
  const Chevron = opened ? ChevronUp : ChevronDown;
  return (
    <li aria-current={me ? "true" : undefined} className={cn(me && "bg-game-highlight")}>
      {href ? (
        <Link
          href={href}
          scroll={false}
          aria-expanded={opened ? "true" : "false"}
          className={cn(row, "hover:bg-game-highlight/60")}
        >
          {content}
          <Chevron className="size-5 shrink-0 text-game-ink-soft" />
        </Link>
      ) : (
        <div className={row}>{content}</div>
      )}
      {opened &&
        (opened.scored ? (
          <ScoredTeam
            scored={opened.scored}
            label={t.teamOf(line.pseudo)}
            className="mx-4 mb-3 rounded-xl border border-game-line"
          />
        ) : (
          <p className="mx-4 mb-3 text-sm text-game-ink-soft">{t.teamHidden}</p>
        ))}
    </li>
  );
}
