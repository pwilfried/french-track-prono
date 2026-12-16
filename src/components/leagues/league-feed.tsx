"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { buttonVariants } from "@/components/ui/button";
import { firstMoments, type FeedGroup, type FeedGroupTitle } from "@/domain/league-moments";
import { NO_REACTIONS, type MomentReactions as Reactions } from "@/domain/moment-reactions";

import { MomentCard } from "./moment-card";
import { MomentReactions, type MomentReactionActions } from "./moment-reactions";

const text = messages.leagues.feed;

const titleOf = (title: FeedGroupTitle) =>
  title.kind === "tonight"
    ? text.tonight(title.competitionName)
    : title.kind === "yesterday"
      ? text.yesterday
      : text.day(title.day);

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
          <ul className="flex flex-col gap-2">
            {group.moments.map((moment) => (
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
            ))}
          </ul>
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
