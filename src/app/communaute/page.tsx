import Link from "next/link";
import { redirect } from "next/navigation";

import { PAGE_TITLE } from "@/components/game/section-title";
import { CommunityFeed } from "@/components/community/community-feed";
import { ErrorNotice } from "@/components/error-notice";
import { leagueNews } from "@/domain/community";
import { competitionDay } from "@/domain/competition";

import { recordAnnouncementUseAction, votePollAction } from "../community-actions";
import { COMMUNITY_MOMENTS, loadCommunity, loadGameMoments } from "../community-data";
import { messages } from "../messages.fr";
import { getCurrentUser } from "../session";

export default async function CommunityPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/communaute")}`);
  const [community, game] = await Promise.all([
    loadCommunity(COMMUNITY_MOMENTS),
    loadGameMoments(),
  ]);
  const now = new Date();

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <header className="px-4 pt-6 pb-2">
        <div className="mx-auto max-w-md">
          <h1 className={`${PAGE_TITLE} text-4xl [overflow-wrap:anywhere]`}>
            {messages.community.pageTitle}
          </h1>
          <p className="mt-2 text-game-ink-soft">{messages.community.pageSubtitle}</p>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6">
        {community ? (
          <CommunityFeed
            game={game}
            today={competitionDay(now.toISOString())}
            leagueNews={leagueNews(community.moments, now)}
            announcements={community.announcements}
            challenges={community.challenges}
            polls={community.polls}
            now={now}
            vote={votePollAction}
            record={recordAnnouncementUseAction}
          />
        ) : (
          <ErrorNotice retryHref="/communaute" message={messages.errors.COMMUNITY_UNAVAILABLE} />
        )}
        <Link
          href="/"
          className="inline-flex min-h-11 items-center self-center text-sm font-bold text-game-ink underline underline-offset-4"
        >
          {messages.community.back}
        </Link>
      </div>
    </main>
  );
}
