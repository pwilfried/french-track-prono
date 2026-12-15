"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import type { ChallengeVerdict } from "@/domain/frenchtrack";
import type { EveningNews } from "@/domain/home";
import type { EveningRecap } from "@/domain/ranking";
import { cn } from "@/lib/utils";

import { homeCard, homeHeading } from "./home-styles";

const text = messages.playerHome.friends;

const link = "inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4";

export type FriendsLeague = {
  id: string;
  name: string;
  recap: EveningRecap;
  /** What moved over the last evening; null before any, or for a player who just joined. */
  news: EveningNews | null;
};

/** « Battez FrenchTrack »: the open challenge that locks first, else the last one (#674). */
export type FriendsChallenge = {
  slug: string;
  discipline: string;
  gender: "F" | "M" | "X";
  /** Still open to predictions. */
  open: boolean;
  points: number | null;
  mine: number | null;
  verdict: ChallengeVerdict | null;
};

/**
 * « Toi et tes potes » (#1451): the place in one of my leagues (the main one first, the others in
 * a picker), what moved over the last evening (#1450), my two neighbours ahead and me, then one
 * line to « Battez FrenchTrack ». Without a readable ranking, says so; without a league, how to
 * create or join one.
 */
export function FriendsBlock({
  leagues,
  initialId,
  challenge,
}: {
  /** Null: the player is in no league. */
  leagues: FriendsLeague[] | null;
  initialId: string | null;
  challenge: FriendsChallenge | null;
}) {
  const [selectedId, setSelectedId] = useState(initialId);
  if (!leagues) return <NoLeague />;
  const league = leagues.find((l) => l.id === selectedId) ?? leagues[0];

  return (
    <section aria-labelledby="friends" className={cn(homeCard, "flex flex-col gap-3")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="friends" className={homeHeading}>
          {text.title}
        </h2>
        {leagues.length > 1 && league ? (
          <span className="relative min-w-0 max-w-full">
            <select
              aria-label={text.pick}
              value={league.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="min-h-11 max-w-full appearance-none truncate rounded-full border border-foreground/30 bg-transparent py-2 pr-8 pl-3 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs"
            >
              ▾
            </span>
          </span>
        ) : league ? (
          <p className="min-w-0 truncate text-sm font-bold">{league.name}</p>
        ) : null}
      </div>
      {league ? <Standing league={league} /> : <p className="text-sm">{text.unavailable}</p>}
      {challenge ? <ChallengeLine {...challenge} /> : null}
    </section>
  );
}

function Standing({ league }: { league: FriendsLeague }) {
  const { recap, news } = league;
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-game text-5xl leading-none font-black tabular-nums">
          {recap.rank}
          <span className="text-2xl">{text.rankSuffix(recap.rank)}</span>
        </span>
        <span className="text-sm text-muted-foreground">
          {text.of(recap.players, recap.points)}
        </span>
      </p>
      {news ? (
        <p className="font-bold [overflow-wrap:anywhere]" data-evening-news={news.kind}>
          {newsText(news)}
        </p>
      ) : null}
      {recap.players > 1 ? (
        <ol className="flex flex-col gap-1">
          {recap.above.map((row) => (
            <li key={row.rank} className="flex min-h-11 items-center gap-3 rounded-xl px-3">
              <span className="w-8 font-game text-lg font-bold tabular-nums text-muted-foreground">
                {row.rank}
              </span>
              <span className="min-w-0 flex-1 truncate">{row.pseudo}</span>
              <span className="font-game text-xl font-bold tabular-nums">{row.points}</span>
            </li>
          ))}
          <li
            aria-current="true"
            className="flex min-h-11 items-center gap-3 rounded-xl border border-primary/60 bg-primary-soft px-3 font-bold text-primary-ink"
          >
            <span className="w-8 font-game text-lg tabular-nums">{recap.rank}</span>
            <span className="min-w-0 flex-1 truncate">{text.me}</span>
            <span className="font-game text-xl tabular-nums">{recap.points}</span>
          </li>
        </ol>
      ) : null}
      <Link href={`/ligues/${league.id}`} className={cn(link, "self-start")}>
        {text.ranking}
      </Link>
    </>
  );
}

function newsText(news: EveningNews): string {
  switch (news.kind) {
    case "passed":
      return text.news.passed(news.pseudo, news.others, news.gap, news.when);
    case "gained":
      return text.news.gained(news.places, news.when);
    case "held":
      return text.news.held(news.when);
    case "alone":
      return text.news.alone;
  }
}

function ChallengeLine({
  slug,
  discipline,
  gender,
  open,
  points,
  mine,
  verdict,
}: FriendsChallenge) {
  const line = text.challenge;
  const detail =
    verdict && mine !== null && points !== null
      ? `${line.score(mine, points)}, ${line.verdict[verdict]}`
      : verdict
        ? line.verdict[verdict]
        : open
          ? line.open
          : line.waiting;
  return (
    <Link
      href={`/epreuves/${slug}`}
      data-home-challenge
      className="-mx-1 flex min-h-11 items-center gap-3 rounded-xl border-t border-game-line px-1 pt-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-game-night"
      >
        {/* Outlined logo: white letters on the night square, in light and dark. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/frenchtrack-dark.png"
          alt=""
          width={274}
          height={318}
          className="h-9 w-auto"
        />
      </span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <strong>{line.name}</strong> {line.rest(messages.events.name(discipline, gender), detail)}
      </span>
      <span aria-hidden="true" className="text-lg text-muted-foreground">
        ›
      </span>
    </Link>
  );
}

function NoLeague() {
  return (
    <section aria-labelledby="my-league" className={cn(homeCard, "flex flex-col gap-2.5")}>
      <h2 id="my-league" className="font-display text-xl font-extrabold leading-tight">
        {messages.playerHome.league.emptyTitle}
      </h2>
      <p className="text-sm text-muted-foreground">{messages.playerHome.league.emptyText}</p>
      <Link href="/ligues/creer" className={buttonVariants()}>
        {messages.playerHome.league.create}
      </Link>
      <Link href="/ligues" className={cn(link, "self-center")}>
        {messages.playerHome.league.joinPublic}
      </Link>
    </section>
  );
}
