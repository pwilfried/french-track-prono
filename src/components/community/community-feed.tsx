"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { MomentIcon } from "@/components/leagues/moment-card";
import { buttonVariants } from "@/components/ui/button";
import type { Announcement, LeagueEvening, Poll } from "@/domain/community";
import type { ChallengeMoment } from "@/domain/frenchtrack";
import { cn } from "@/lib/utils";

import { ChallengeMomentCard } from "./challenge-moment-card";
import { AnnouncementLink } from "./announcement-card";
import { PollCard, type VoteAction } from "./poll-card";

const text = messages.community.feed;

type Filter = keyof typeof text.filters;
const FILTERS: Filter[] = ["all", "forYou", "leagues", "frenchtrack"];

const heading = "font-display text-lg font-extrabold leading-tight";
const STEP: Record<"gold" | "silver" | "bronze", string> = {
  gold: "h-20 bg-[#FFC857] text-[#052B5C]",
  silver: "h-14 bg-[#D5DBE5] text-[#052B5C]",
  bronze: "h-10 bg-[#C98B52] text-[#052B5C]",
};

/** The podium of a season end, drawn in 3 steps: 1st in the middle and higher. */
function Podium({ evening }: { evening: LeagueEvening }) {
  const trophy = evening.seasonEnd?.trophy;
  const podium = trophy?.podium ?? [];
  const order = [podium[1], podium[0], podium[2]].filter(Boolean);
  return (
    <ol aria-label={text.podiumLabel} className="flex items-end justify-center gap-2 pt-2">
      {order.map((step) => (
        <li key={step.metal} className="flex w-24 min-w-0 flex-col items-center gap-1">
          {step.metal === "gold" && trophy?.animal && <Animal kind={trophy.animal} size="small" />}
          <span className="w-full break-words text-center text-sm font-bold">{step.pseudo}</span>
          <span
            className={cn(
              "grid w-full place-items-center rounded-t-lg font-display text-lg font-extrabold",
              STEP[step.metal],
            )}
          >
            {text.places[step.metal]}
          </span>
        </li>
      ))}
    </ol>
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
            className="flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2"
          >
            <MomentIcon emoji={messages.leagues.feed.emoji[m.kind]} />
            <span className="flex min-w-0 flex-col">
              <span className="break-words text-sm font-bold">
                {messages.leagues.feed.label[m.kind]}
              </span>
              <span className="break-words text-xs text-muted-foreground">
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
    <li className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-3.5 py-3">
      <p className="text-xs font-semibold text-muted-foreground">{text.seasonEnd(day)}</p>
      <h3 className={cn(heading, "break-words")}>{evening.leagueName}</h3>
      <Podium evening={evening} />
      <p className="break-words text-sm">{text.winnerLine(end.pseudo, name)}</p>
      {evening.awards.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
            {text.awards(evening.awards.length)}
            <span
              aria-hidden="true"
              className="transition-transform group-open:rotate-90 motion-reduce:transition-none"
            >
              ›
            </span>
          </summary>
          <ul className="flex flex-col gap-1">
            {evening.awards.map((m) => (
              <li key={m.key} className="flex min-h-11 items-center gap-2 text-sm">
                <span aria-hidden>
                  {m.trophy
                    ? messages.leagues.feed.trophyEmoji[m.trophy.kind]
                    : messages.leagues.feed.emoji[m.kind]}
                </span>
                <span className="min-w-0 break-words">
                  <strong>{messages.leagues.feed.label[m.kind]}</strong> · {m.pseudo}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {evening.lines.map((m) => (
        <p key={m.key} className="text-xs text-muted-foreground">
          {messages.leagues.feed.label[m.kind]} · {m.pseudo}
        </p>
      ))}
    </li>
  );
}

/** FrenchTrack announcements as simple lines: a red round for an episode, the emoji otherwise. */
function AnnouncementLine({ announcement, now }: { announcement: Announcement; now: Date }) {
  const { kind, title, link, publishedAt } = announcement;
  const content = (
    <>
      {kind === "episode" ? (
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-[#E03020] text-white"
        >
          ▶
        </span>
      ) : (
        <MomentIcon emoji={messages.community.announcement.emoji[kind]} />
      )}
      <span className="flex min-w-0 flex-col">
        <span className="break-words text-sm font-bold">{title}</span>
        <span className="text-xs text-muted-foreground">
          {kind === "episode"
            ? `${text.episode}, ${text.ago(publishedAt, now)}`
            : messages.community.announcement.label[kind]}
        </span>
      </span>
    </>
  );
  const box =
    "flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2";
  return (
    <li>
      {link ? (
        <AnnouncementLink link={link} label={title} className={cn(box, "hover:bg-muted/50")} />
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
      <div role="group" aria-label={text.filtersLabel} className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "min-h-11 rounded-full border px-4 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary",
              filter === f
                ? "border-[#F5C542] bg-[#F5C542] text-[#052B5C]"
                : "border-border bg-card",
            )}
          >
            {text.filters[f]}
          </button>
        ))}
      </div>
      {empty ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{text.empty}</p>
          <Link
            href="/competitions"
            className={cn(buttonVariants({ variant: "outline" }), "self-start")}
          >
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
