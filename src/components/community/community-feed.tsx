"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { ChevronRight } from "@/components/game/icons";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { SECTION_TITLE } from "@/components/game/section-title";
import { MomentGlyph } from "@/components/leagues/moment-card";
import type { Announcement, LeagueEvening, Poll } from "@/domain/community";
import type { ChallengeMoment } from "@/domain/frenchtrack";
import { cn } from "@/lib/utils";

import { ChallengeMomentCard } from "./challenge-moment-card";
import { AnnouncementLink } from "./announcement-card";
import { AnnouncementGlyph, COMMUNITY_CARD, TileIcon } from "./community-tile";
import { PollCard, type VoteAction } from "./poll-card";

const text = messages.community.feed;

type Filter = keyof typeof text.filters;
const FILTERS: Filter[] = ["all", "forYou", "leagues", "frenchtrack"];

const heading = SECTION_TITLE;
const STEP: Record<"gold" | "silver" | "bronze", string> = {
  gold: "h-20 bg-game-medal-gold",
  silver: "h-14 bg-game-medal-silver",
  bronze: "h-10 bg-game-medal-bronze",
};

/** The podium of a season end, drawn in 3 steps: 1st in the middle and higher. */
function Podium({ evening }: { evening: LeagueEvening }) {
  const trophy = evening.seasonEnd?.trophy;
  const podium = trophy?.podium ?? [];
  const order = [podium[1], podium[0], podium[2]].filter(Boolean);
  return (
    <div className="flex flex-col">
      <ol aria-label={text.podiumLabel} className="flex items-end justify-center gap-2 pt-2">
        {order.map((step) => (
          <li key={step.metal} className="flex w-24 min-w-0 flex-col items-center gap-1">
            {step.metal === "gold" && trophy?.animal && (
              <Animal kind={trophy.animal} size="small" />
            )}
            <span className="w-full text-center text-sm font-bold break-words text-game-ink">
              {step.pseudo}
            </span>
            <span
              className={cn(
                "grid w-full place-items-center rounded-t-md font-game text-2xl font-black text-game-night",
                STEP[step.metal],
              )}
            >
              {text.places[step.metal]}
            </span>
          </li>
        ))}
      </ol>
      <div aria-hidden className="h-2 bg-game-tartan" />
    </div>
  );
}

/** One evening of one league: a season end with its podium, or simple lines. */
function EveningCard({ evening }: { evening: LeagueEvening }) {
  const day = text.day(evening.happenedAt);
  const end = evening.seasonEnd;
  if (!end) {
    return (
      <>
        {evening.lines.map((m) => (
          <li
            key={`${m.leagueId}:${m.key}`}
            className={cn(COMMUNITY_CARD, "flex min-h-11 items-center gap-3 py-2")}
          >
            <TileIcon>
              <MomentGlyph kind={m.kind} />
            </TileIcon>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-bold break-words text-game-ink">
                {messages.leagues.feed.label[m.kind]}
              </span>
              <span className="text-xs break-words text-game-ink-soft">
                {text.lineMeta(m.leagueName, text.day(m.happenedAt))}
              </span>
            </span>
          </li>
        ))}
      </>
    );
  }
  const trophy = end.trophy;
  const name = trophy
    ? `${trophy.animal ? messages.band.animals[trophy.animal] : messages.trophies.kinds[trophy.kind].name} ${messages.band.metals.gold}`
    : "";
  return (
    <li className={cn(COMMUNITY_CARD, "flex flex-col gap-2")}>
      <p className="text-xs font-semibold text-game-ink-soft">{text.seasonEnd(day)}</p>
      <h3 className="font-game text-2xl leading-none font-black break-words text-game-ink uppercase">
        {evening.leagueName}
      </h3>
      <Podium evening={evening} />
      <p className="text-sm break-words text-game-ink">{text.winnerLine(end.pseudo, name)}</p>
      {evening.awards.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-game-gold-text [&::-webkit-details-marker]:hidden">
            {text.awards(evening.awards.length)}
            <span
              aria-hidden="true"
              className="transition-transform group-open:rotate-90 motion-reduce:transition-none"
            >
              <ChevronRight />
            </span>
          </summary>
          <ul className="flex flex-col gap-1">
            {evening.awards.map((m) => (
              <li key={m.key} className="flex min-h-11 items-center gap-2 text-sm text-game-ink">
                <span aria-hidden>
                  <MomentGlyph kind={m.kind} trophy={m.trophy} />
                </span>
                <span className="min-w-0 break-words">
                  {text.awardLine(messages.leagues.feed.label[m.kind], m.pseudo)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {evening.lines.map((m) => (
        <p key={m.key} className="text-xs text-game-ink-soft">
          {text.awardLine(messages.leagues.feed.label[m.kind], m.pseudo)}
        </p>
      ))}
    </li>
  );
}

/** FrenchTrack announcements as simple lines: a red round for an episode, a line picto otherwise. */
function AnnouncementLine({ announcement, now }: { announcement: Announcement; now: Date }) {
  const { kind, title, link, publishedAt } = announcement;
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
        <AnnouncementLink link={link} label={title} className={cn(box, "hover:bg-game-tile")} />
      ) : (
        <div className={box}>{content}</div>
      )}
    </li>
  );
}

/**
 * The page « Ma communauté » (#1452): « Pour toi » first (the open poll), then one card per league
 * evening, then FrenchTrack. The chips filter the three parts.
 */
export function CommunityFeed({
  evenings,
  announcements,
  challenges = [],
  polls,
  now,
  vote,
}: {
  evenings: LeagueEvening[];
  announcements: Announcement[];
  /** « Battez FrenchTrack » of the season, shown with FrenchTrack. */
  challenges?: ChallengeMoment[];
  polls: Poll[];
  now: Date;
  vote: VoteAction;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const openPolls = polls.filter((p) => Date.parse(p.closesAt) > now.getTime());
  const forYou = filter === "all" || filter === "forYou";
  const leagues = filter === "all" || filter === "leagues";
  const frenchtrack = filter === "all" || filter === "frenchtrack";
  const empty = evenings.length + announcements.length + challenges.length + polls.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-label={text.filtersLabel}
        className="grid grid-cols-2 gap-1 rounded-3xl bg-game-track p-1 min-[360px]:flex min-[360px]:rounded-full"
      >
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "min-h-11 min-w-0 flex-1 rounded-full px-3 text-sm font-bold focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
              filter === f ? "bg-game-pick text-game-tab-ink" : "text-game-track-ink",
            )}
          >
            {text.filters[f]}
          </button>
        ))}
      </div>
      {empty ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-game-ink-soft">{text.empty}</p>
          <Link href="/competitions" className={GAME_OUTLINE_BUTTON}>
            {text.emptyAction}
          </Link>
        </div>
      ) : (
        <>
          {forYou && polls.length > 0 && (
            <section aria-labelledby="feed-for-you" className="flex flex-col gap-2">
              <h2 id="feed-for-you" className={heading}>
                {text.forYouTitle}
              </h2>
              <ul className="flex flex-col gap-2">
                {[...polls]
                  .sort((a, b) => Number(openPolls.includes(b)) - Number(openPolls.includes(a)))
                  .map((p) => (
                    <li key={p.id}>
                      <PollCard poll={p} now={now} vote={vote} />
                    </li>
                  ))}
              </ul>
            </section>
          )}
          {leagues && evenings.length > 0 && (
            <section aria-labelledby="feed-leagues" className="flex flex-col gap-2">
              <h2 id="feed-leagues" className={heading}>
                {text.leaguesTitle}
              </h2>
              <ul className="flex flex-col gap-2">
                {evenings.map((e) => (
                  <EveningCard key={e.id} evening={e} />
                ))}
              </ul>
            </section>
          )}
          {frenchtrack && announcements.length + challenges.length > 0 && (
            <section aria-labelledby="feed-frenchtrack" className="flex flex-col gap-2">
              <h2 id="feed-frenchtrack" className={heading}>
                {text.frenchtrackTitle}
              </h2>
              <ul className="flex flex-col gap-2">
                {announcements.map((a) => (
                  <AnnouncementLine key={a.id} announcement={a} now={now} />
                ))}
                {challenges.map((c) => (
                  <li key={c.key}>
                    <ChallengeMomentCard moment={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
