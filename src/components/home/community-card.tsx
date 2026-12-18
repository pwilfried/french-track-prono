import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { VoteAction } from "@/components/community/poll-card";
import { ErrorNotice } from "@/components/error-notice";
import { ChevronRight } from "@/components/game/icons";
import type { HomeCommunityCard, HomeNews } from "@/domain/community";
import { cn } from "@/lib/utils";

import { HeldPoll } from "./held-poll";
import { homeCard, homeHeading } from "./home-styles";

const text = messages.community;

const NEWS_HREF = "/communaute";

/**
 * « Ma communauté » on the home (#1846): an open poll to vote in, else the 3 latest news (the kind,
 * one sentence, a chevron), and « Tout voir » to the community page. `card` undefined: the
 * community could not be read.
 */
export function CommunityCard({
  card,
  news = [],
  now,
  vote,
}: {
  card: HomeCommunityCard | null | undefined;
  news?: HomeNews[];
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
            href={NEWS_HREF}
            className="inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
          >
            {text.seeAll}
          </Link>
        ) : null}
      </div>
      {card === undefined ? (
        <ErrorNotice retryHref="/" message={messages.errors.COMMUNITY_UNAVAILABLE} />
      ) : (
        <HeldPoll poll={card?.kind === "poll" ? card.poll : undefined} now={now} vote={vote}>
          {card?.kind === "poll" ? null : news.length === 0 ? (
            <p className="text-sm text-muted-foreground">{text.empty}</p>
          ) : (
            <ul className="flex flex-col">
              {news.map((n) => (
                <li key={n.id}>
                  <Link href={NEWS_HREF} className="flex min-h-11 items-center gap-2 py-1 text-sm">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {text.news[n.kind === "challenge" ? "announcement" : n.kind]}
                      </span>
                      <span className="font-bold break-words">
                        {n.kind === "badges"
                          ? text.news.badgesText(n.count ?? 0)
                          : n.kind === "season_end"
                            ? text.news.seasonEndText(n.leagueName ?? "")
                            : n.text}
                      </span>
                    </span>
                    <span aria-hidden className="shrink-0">
                      <ChevronRight />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </HeldPoll>
      )}
    </section>
  );
}
