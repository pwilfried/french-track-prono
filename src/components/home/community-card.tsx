import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { AnnouncementCard } from "@/components/community/announcement-card";
import type { VoteAction } from "@/components/community/poll-card";
import { ErrorNotice } from "@/components/error-notice";
import { FRENCHTRACK_ACCOUNTS } from "@/components/legal/social-icons";
import { MomentCard } from "@/components/leagues/moment-card";
import type { HomeCommunityCard } from "@/domain/community";
import { cn } from "@/lib/utils";

import { HeldPoll } from "./held-poll";
import { homeCard, homeHeading } from "./home-styles";

const text = messages.community;
const PODCAST = FRENCHTRACK_ACCOUNTS.find((account) => account.icon === "podcast")!;

/**
 * « Ma communauté » on the home (#1451): one card only, the most useful of the moment (an open
 * poll, the latest episode, the latest announcement, the end of a league's season), and « Tout
 * voir (n) » to the community page. `card` undefined: the community could not be read.
 */
export function CommunityCard({
  card,
  count,
  now,
  vote,
}: {
  card: HomeCommunityCard | null | undefined;
  /** Everything the community page lists. */
  count: number;
  now: Date;
  vote: VoteAction;
}) {
  return (
    <section aria-labelledby="community" className={cn(homeCard, "flex flex-col gap-3")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="community" className={homeHeading}>
          {text.homeTitle}
        </h2>
        {card !== undefined ? (
          <Link
            href="/communaute"
            className="inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
          >
            {count > 0 ? text.seeAllCount(count) : text.seeAll}
          </Link>
        ) : null}
      </div>
      {card === undefined ? (
        <ErrorNotice retryHref="/" message={messages.errors.COMMUNITY_UNAVAILABLE} />
      ) : (
        <HeldPoll poll={card?.kind === "poll" ? card.poll : undefined} now={now} vote={vote}>
          {card === null ? (
            <p className="text-sm text-muted-foreground">{text.empty}</p>
          ) : card.kind === "episode" ? (
            <AnnouncementCard
              announcement={{ ...card.announcement, link: card.announcement.link ?? PODCAST.href }}
            />
          ) : card.kind === "announcement" ? (
            <AnnouncementCard announcement={card.announcement} />
          ) : card.kind === "season_end" ? (
            <MomentCard moment={card.moment} leagueName={card.moment.leagueName} />
          ) : null}
        </HeldPoll>
      )}
    </section>
  );
}
