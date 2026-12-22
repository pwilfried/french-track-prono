import Link from "next/link";
import { redirect } from "next/navigation";

import { PAGE_TITLE } from "@/components/game/section-title";
import { CommunityFeed } from "@/components/community/community-feed";
import { ErrorNotice } from "@/components/error-notice";
import { competitionDay } from "@/domain/competition";
import { leagueFeedItems } from "@/domain/community";

import { recordAnnouncementUseAction, votePollAction } from "../community-actions";
import { COMMUNITY_MOMENTS, loadCommunity } from "../community-data";
import { messages } from "../messages.fr";
import { getCurrentUser } from "../session";

export default async function CommunityPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/communaute")}`);
  const community = await loadCommunity(COMMUNITY_MOMENTS);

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
            items={leagueFeedItems(community.moments, competitionDay)}
            announcements={community.announcements}
            challenges={community.challenges}
            polls={community.polls}
            now={new Date()}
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
