"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { buttonVariants } from "@/components/ui/button";
import {
  firstMoments,
  type FeedGroup,
  type FeedGroupTitle,
  type FeedMoment,
} from "@/domain/league-moments";
import { NO_REACTIONS, type MomentReactions as Reactions } from "@/domain/moment-reactions";

import { MomentCard } from "./moment-card";
import { MomentReactions, type MomentReactionActions } from "./moment-reactions";

const text = messages.leagues.feed;

/** Badges of one day shown before the rest fold under « Voir les n badges » (#1989). */
const BADGES_SHOWN = 3;

const titleOf = (title: FeedGroupTitle) =>
  title.kind === "tonight"
    ? text.tonight(title.competitionName)
    : title.kind === "yesterday"
      ? text.yesterday
      : text.day(title.day);

/** The moments of a group; badges past the third fold under « Voir les n badges ». */
function withFoldedBadges(moments: FeedMoment[], render: (m: FeedMoment) => ReactNode) {
  const badges = moments.filter((m) => m.kind === "badge");
  if (badges.length <= BADGES_SHOWN) return moments.map(render);
  const hidden = new Set(badges.slice(BADGES_SHOWN).map((m) => m.key));
  return [
    ...moments.filter((m) => !hidden.has(m.key)).map(render),
    <li key="badges-more">
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
          {text.seeBadges(hidden.size)}
        </summary>
        <ul className="flex flex-col gap-2 pt-2">
          {moments.filter((m) => hidden.has(m.key)).map(render)}
        </ul>
      </details>
    </li>,
  ];
}

/**
 * The « Fil » tab of a league (#671), prediction or Manager (#875): the moments the app tells,
 * latest first, grouped « Ce soir · <compétition> », « Hier », then by day. Nobody writes in it:
 * the members react with the six drawn moments and preset messages (#672, #1728), when `reactions` are given. Empty:
 * what it will tell, and the next thing to do. With `pageSize`, it shows that many cards, then
 * « Voir plus » shows as many more (#979).
 */
export function LeagueFeed({
  groups,
  reactions,
  empty = { text: text.empty, href: "/competitions", action: messages.ranking.predict },
  pageSize,
  game = false,
}: {
  /** The game direction (#1624): game cards, capitals titles, no emoji on the cards. */
  game?: boolean;
  groups: FeedGroup[];
  reactions?: {
    leagueId: string;
    byMoment: Record<string, Reactions>;
    actions: MomentReactionActions;
  };
  /** What an empty feed says, and its next action: a Manager league points to its mercato. */
  empty?: { text: string; href: string; action: string };
  /** How many cards the feed shows at first, and adds at each « Voir plus ». */
  pageSize?: number;
}) {
  const [shown, setShown] = useState(pageSize ?? Infinity);
  const renderMoment = (moment: FeedMoment) => (
    <li key={moment.key}>
      <MomentCard moment={moment} game={game}>
        {reactions && (
          <MomentReactions
            leagueId={reactions.leagueId}
            momentKey={moment.key}
            reactions={reactions.byMoment[moment.key] ?? NO_REACTIONS}
            actions={reactions.actions}
          />
        )}
      </MomentCard>
    </li>
  );
  const total = groups.reduce((n, g) => n + g.moments.length, 0);
  if (groups.length === 0) {
    return (
      <div
        className={
          game
            ? "flex flex-col gap-3 rounded-2xl bg-game-card p-4"
            : "flex flex-col gap-3 rounded-card bg-muted p-4"
        }
      >
        <p className={game ? "text-game-ink-soft" : "text-sm text-muted-foreground"}>
          {empty.text}
        </p>
        <Link
          href={empty.href}
          className={
            game
              ? `${GAME_ACTION_BUTTON} self-start`
              : `${buttonVariants({ variant: "outline" })} self-start`
          }
        >
          {empty.action}
        </Link>
      </div>
    );
  }
  return (
    <section aria-label={text.title} className="flex flex-col gap-4">
      {firstMoments(groups, shown).map((group) => (
        <section
          key={group.id}
          aria-labelledby={`feed-${group.id}`}
          className="flex flex-col gap-2"
        >
          <h2
            id={`feed-${group.id}`}
            className={
              game
                ? `${PAGE_TITLE} break-words text-2xl`
                : "break-words text-xs font-bold uppercase tracking-wider text-muted-foreground"
            }
          >
            {titleOf(group.title)}
          </h2>
          <ul className="flex flex-col gap-2">{withFoldedBadges(group.moments, renderMoment)}</ul>
        </section>
      ))}
      {pageSize !== undefined && shown < total && (
        <button
          type="button"
          className={
            game ? GAME_OUTLINE_BUTTON : `${buttonVariants({ variant: "outline" })} self-center`
          }
          onClick={() => setShown((n) => n + pageSize)}
        >
          {text.more}
        </button>
      )}
    </section>
  );
}
