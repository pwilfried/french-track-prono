"use client";

import Link from "next/link";
import { useEffect } from "react";

import { messages } from "@/app/messages.fr";
import { ChevronRight } from "@/components/game/icons";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import type { Announcement, LeagueNews, Poll } from "@/domain/community";
import type { ChallengeMoment } from "@/domain/frenchtrack";
import type { GameMomentsView } from "@/domain/game-moments";
import { cn } from "@/lib/utils";

import { ChallengeMomentCard } from "./challenge-moment-card";
import { AnnouncementLink } from "./announcement-card";
import {
  AnnouncementGlyph,
  COMMUNITY_CARD,
  GAME_SECTION_HEADING,
  TileIcon,
} from "./community-tile";
import { GameMomentsSection } from "./game-moments-section";
import { PollCard, type VoteAction } from "./poll-card";

const text = messages.community.feed;

const heading = GAME_SECTION_HEADING;
/** « Dans tes ligues »: at most 3 lines, then « Voir mes ligues » (#1989). */
const LEAGUE_LINES = 3;

/** Counts one view or click of an announcement (aggregated, nobody named, #1328). */
export type RecordUse = (id: string, what: "view" | "click") => Promise<void>;

/** FrenchTrack announcements as simple lines: a red round for an episode, a line picto otherwise. */
function AnnouncementLine({
  announcement,
  now,
  record,
}: {
  announcement: Announcement;
  now: Date;
  record?: RecordUse;
}) {
  const { id, kind, title, link, publishedAt } = announcement;
  useEffect(() => {
    void record?.(id, "view");
  }, [id, record]);
  const content = (
    <>
      <TileIcon red={kind === "episode"}>
        <AnnouncementGlyph kind={kind} />
      </TileIcon>
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-bold break-words text-game-ink">{title}</span>
        <span className="text-xs text-game-ink-soft">
          {kind === "episode"
            ? `${text.episode}, ${text.ago(publishedAt, now)}`
            : messages.community.announcement.label[kind]}
        </span>
      </span>
    </>
  );
  const box = cn(COMMUNITY_CARD, "flex min-h-11 items-center gap-3 py-2");
  return (
    <li>
      {link ? (
        <AnnouncementLink
          link={link}
          label={title}
          className={cn(box, "hover:bg-game-tile")}
          onOpen={() => void record?.(id, "click")}
        />
      ) : (
        <div className={box}>{content}</div>
      )}
    </li>
  );
}

/**
 * « Dans tes ligues » (#1989): one line per league that moved in the last 24 hours, a tap opens its
 * vestiaire. Nothing at all when no league has news.
 */
function LeagueNewsSection({ news }: { news: LeagueNews[] }) {
  if (news.length === 0) return null;
  return (
    <section aria-labelledby="feed-leagues" className="flex flex-col gap-2">
      <h2 id="feed-leagues" className={heading}>
        {text.leaguesTitle}
      </h2>
      <ul className={cn(COMMUNITY_CARD, "flex flex-col divide-y divide-game-edge py-1")}>
        {news.slice(0, LEAGUE_LINES).map((n) => (
          <li key={n.leagueId}>
            <Link
              href={`/ligues/${n.leagueId}?onglet=fil`}
              className="flex min-h-11 items-center gap-3 py-2 hover:bg-game-tile"
            >
              <span className="min-w-0 flex-1 text-sm font-bold break-words text-game-ink">
                {n.leagueName}
              </span>
              <span className="sr-only"> : </span>
              <span className="shrink-0 rounded-full bg-game-gold px-2.5 py-1 text-xs font-extrabold whitespace-nowrap text-game-night">
                {text.leagueCount(n.count)}
              </span>
              <span aria-hidden className="shrink-0">
                <ChevronRight />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {news.length > LEAGUE_LINES && (
        <Link href="/ligues" className={GAME_OUTLINE_BUTTON}>
          {text.seeLeagues}
        </Link>
      )}
    </section>
  );
}

/**
 * The page « Ma communauté » (#1989): an open poll, « Dans tout le jeu » (the big moments of the
 * whole game, #1992), « Dans tes ligues » (one line per league with news, no moment of a league
 * here: they live in its vestiaire), then what FrenchTrack publishes.
 */
export function CommunityFeed({
  game = null,
  today = "",
  leagueNews,
  announcements,
  challenges = [],
  polls,
  now,
  vote,
  record,
}: {
  /** The big moments of the whole game; null or absent: none. */
  game?: GameMomentsView | null;
  /** YYYY-MM-DD, Paris: the evening of « Ce soir ». */
  today?: string;
  leagueNews: LeagueNews[];
  announcements: Announcement[];
  /** « Battez FrenchTrack » of the season, shown with FrenchTrack. */
  challenges?: ChallengeMoment[];
  polls: Poll[];
  now: Date;
  vote: VoteAction;
  /** Counts the views and clicks of announcements; absent in stories. */
  record?: RecordUse;
}) {
  const open = polls.filter((p) => Date.parse(p.closesAt) > now.getTime());
  const closed = polls.filter((p) => !open.includes(p));
  const empty =
    !game && leagueNews.length + announcements.length + challenges.length + polls.length === 0;
  const pollItem = (p: Poll) => (
    <li key={p.id}>
      <PollCard poll={p} now={now} vote={vote} />
    </li>
  );

  if (empty) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-game-ink-soft">{text.empty}</p>
        <Link href="/competitions" className={GAME_OUTLINE_BUTTON}>
          {text.emptyAction}
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {open.length > 0 && <ul className="flex flex-col gap-2">{open.map(pollItem)}</ul>}
      <GameMomentsSection view={game} today={today} />
      <LeagueNewsSection news={leagueNews} />
      {announcements.length + challenges.length + closed.length > 0 && (
        <section aria-labelledby="feed-frenchtrack" className="flex flex-col gap-2">
          <h2 id="feed-frenchtrack" className={heading}>
            {text.frenchtrackTitle}
          </h2>
          <ul className="flex flex-col gap-2">
            {closed.map(pollItem)}
            {announcements.map((a) => (
              <AnnouncementLine key={a.id} announcement={a} now={now} record={record} />
            ))}
            {challenges.map((c) => (
              <li key={c.key}>
                <ChallengeMomentCard moment={c} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
