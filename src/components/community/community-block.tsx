import Link from "next/link";

import type { Community } from "@/application/community";
import { messages } from "@/app/messages.fr";
import { ErrorNotice } from "@/components/error-notice";
import { MomentCard } from "@/components/leagues/moment-card";
import { buttonVariants } from "@/components/ui/button";
import { pollPhase } from "@/domain/community";
import { cn } from "@/lib/utils";

import { AnnouncementCard } from "./announcement-card";
import { ChallengeMomentCard } from "./challenge-moment-card";
import { PollCard, type VoteAction } from "./poll-card";

const text = messages.community;

const heading = "text-xs font-bold uppercase tracking-wide text-muted-foreground";

/**
 * « Ma communauté », its page (#673, #1451): the latest moments of all my leagues (each with its
 * league), the FrenchTrack announcements and computed challenges (#877), and the polls. Null: it
 * could not be read. Empty: what will come, and the next thing to do. The home shows one card of
 * it (`CommunityCard`).
 */
export function CommunityBlock({
  community,
  now,
  vote,
}: {
  community: Community | null;
  now: Date;
  vote: VoteAction;
}) {
  const frame = (children: React.ReactNode) => (
    <section aria-label={text.pageTitle} className="flex flex-col gap-3">
      {children}
    </section>
  );

  if (!community) {
    return frame(
      <ErrorNotice retryHref="/communaute" message={messages.errors.COMMUNITY_UNAVAILABLE} />,
    );
  }

  // An open poll first: it is the one thing the player can do here.
  const polls = [...community.polls].sort(
    (a, b) => Number(pollPhase(b, now) === "open") - Number(pollPhase(a, now) === "open"),
  );
  const { announcements, challenges } = community;
  const { moments } = community;

  if (
    announcements.length === 0 &&
    challenges.length === 0 &&
    polls.length === 0 &&
    moments.length === 0
  ) {
    return frame(
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{text.empty}</p>
        <Link
          href="/competitions"
          className={cn(buttonVariants({ variant: "outline" }), "self-start")}
        >
          {messages.ranking.predict}
        </Link>
      </div>,
    );
  }

  const part = (id: string, title: string, children: React.ReactNode) => (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className={heading}>
        {title}
      </h2>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  );

  return frame(
    <>
      {announcements.length + challenges.length > 0 &&
        part("community-announcements", text.announcementsTitle, [
          ...announcements.map((a) => (
            <li key={a.id}>
              <AnnouncementCard announcement={a} />
            </li>
          )),
          ...challenges.map((c) => (
            <li key={c.key}>
              <ChallengeMomentCard moment={c} />
            </li>
          )),
        ])}
      {polls.length > 0 &&
        part(
          "community-polls",
          text.pollsTitle,
          polls.map((p) => (
            <li key={p.id}>
              <PollCard poll={p} now={now} vote={vote} />
            </li>
          )),
        )}
      {moments.length > 0 &&
        part(
          "community-moments",
          text.momentsTitle,
          moments.map((m) => (
            <li key={`${m.leagueId}:${m.key}`}>
              <MomentCard moment={m} leagueName={m.leagueName} />
            </li>
          )),
        )}
    </>,
  );
}
