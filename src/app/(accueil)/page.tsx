import { UseCaseError } from "@/application/errors";
import { listEvents } from "@/application/list-events";
import {
  listReplacementInvitations,
  listReplacementNotices,
  type ReplacementInvitation,
  type ReplacementNotice,
} from "@/application/manager-replacement";
import { ClubNotices } from "@/components/account/club-notices";
import { CommunityCard } from "@/components/home/community-card";
import { CompleteProfileCard } from "@/components/home/complete-profile-card";
import { FunFactCard } from "@/components/home/fun-fact-card";
import { PlayerHome } from "@/components/home/player-home";
import { VisitorHome } from "@/components/home/visitor-home";
import { BackOnTrack, YellowCardSheet } from "@/components/sanctions/sanction-notices";
import { SuspensionCard } from "@/components/sanctions/suspension-card";
import { homeCommunityCard, homeNews } from "@/domain/community";
import { rulesFromScale } from "@/domain/fun-facts";
import { daysUntil } from "@/domain/competition";
import { firstFinalToPredict } from "@/domain/home";

import { findClubsAction } from "../club-actions";
import { votePollAction } from "../community-actions";
import { COMMUNITY_MOMENTS, loadCommunity } from "../community-data";
import { completeProfileAction, completeProfileLaterAction } from "../complete-profile-actions";
import {
  currentCompetition,
  currentDay,
  loadCompetitions,
  type ShownCompetition,
} from "../competition";
import { loadPlayerHome } from "../home-data";
import { replacementPorts } from "../manager/data";
import { ReplacementInvitationCards, ReplacementNotices } from "../manager/replacement-notices";
import { readOr } from "../read-or";
import { closeSanctionNoticeAction } from "../sanction-actions";
import { loadScale } from "../scale";
import { getCurrentUser } from "../session";
import { loadSanctionNotice } from "../suspension";
import { publicEventReader } from "../public-data";

/** The points « Comment ça marche » reads from the scale. */
function stepPoints(scale: Record<string, number>) {
  const exact = scale.exact_slot ?? 0;
  return { exactPoints: exact, perfectPoints: 3 * exact + (scale.perfect_podium ?? 0) };
}

/**
 * The visitor's home (#439, #2101): a trial race counted with the scale in force, then the sign-in
 * and the first open final of the next competition; the card shows that competition while it is to
 * come or has finals still open.
 */
async function Visitor({ coming, today }: { coming: ShownCompetition[]; today: string }) {
  const competition = await currentCompetition();
  const [scale, events] = await Promise.all([
    loadScale(),
    listEvents({ events: publicEventReader() })
      .execute({ competitionSlug: competition.slug })
      .catch((error: unknown) => {
        if (error instanceof UseCaseError) return [];
        throw error;
      }),
  ]);
  const final = firstFinalToPredict(events, new Date());
  const shown = final || coming.some((c) => c.slug === competition.slug) ? competition : null;

  return (
    <VisitorHome
      playHref={
        final ? `/connexion?next=${encodeURIComponent(`/epreuves/${final}`)}` : "/connexion"
      }
      rules={rulesFromScale(scale)}
      competition={
        shown && {
          slug: shown.slug,
          scope: shown.scope,
          venue: shown.venue,
          name: shown.name,
          place: shown.place,
          finals: shown.finals,
          daysLeft: Math.max(0, daysUntil(shown.startsOn, today)),
        }
      }
    />
  );
}

/**
 * Home: a running track behind (#346). A signed-in player sees four blocks, what to play, their
 * friends, a fact and one community card, and the rest folded (#1451); a visitor sees how to play
 * and one button to a first prediction (#439).
 */
export default async function Home() {
  const today = currentDay();
  const now = new Date();
  const user = await getCurrentUser();
  const [
    { coming },
    player,
    scale,
    community,
    replacementNotices,
    replacementInvitations,
    sanctionNotice,
  ] = await Promise.all([
    loadCompetitions(),
    user ? loadPlayerHome(user.userId, now) : Promise.resolve(null),
    loadScale(),
    user ? loadCommunity(COMMUNITY_MOMENTS) : Promise.resolve(null),
    // The creator of a Manager league wants the player replaced (#2263); its error hides nothing.
    user
      ? readOr(
          "manager replacement notices",
          replacementPorts().then((p) => listReplacementNotices(p).execute()),
          [] as ReplacementNotice[],
        )
      : Promise.resolve([] as ReplacementNotice[]),
    // An invitation to take a Manager team (#2271): seen without notifications too.
    user
      ? readOr(
          "manager replacement invitations",
          replacementPorts().then((p) => listReplacementInvitations(p).execute()),
          [] as ReplacementInvitation[],
        )
      : Promise.resolve([] as ReplacementInvitation[]),
    loadSanctionNotice(),
  ]);

  if (!user || !player) {
    return (
      <main id="main" className="flex flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-md flex-col px-4 py-6">
          <Visitor coming={coming} today={today} />
        </div>
      </main>
    );
  }

  const { clubNotices, completeProfile, funFacts, ...home } = player;
  const sanction = sanctionNotice?.sanction;
  const closeSanction = sanction && closeSanctionNoticeAction.bind(null, sanction.id);
  const suspended = sanctionNotice?.kind === "suspended";
  const notices = (
    <>
      {/* A suspended player cannot take a team: the database refuses it. */}
      {!suspended && <ReplacementInvitationCards invitations={replacementInvitations} />}
      <ReplacementNotices notices={replacementNotices} />
      <ClubNotices notices={clubNotices} />
    </>
  );
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6 lg:max-w-5xl">
        {sanctionNotice?.kind === "warned" && closeSanction && (
          <YellowCardSheet
            key={sanctionNotice.sanction.id}
            reason={sanctionNotice.sanction.reason}
            outfit={completeProfile.outfit}
            newPseudo={sanctionNotice.sanction.newPseudo}
            close={closeSanction}
          />
        )}
        {!suspended && notices}
        <PlayerHome
          suspension={
            suspended && sanction
              ? {
                  card: (
                    <SuspensionCard sanction={sanction} outfit={completeProfile.outfit} now={now} />
                  ),
                  forGood: sanction.endsAt === null,
                }
              : null
          }
          welcomeBack={
            sanctionNotice?.kind === "back" && closeSanction ? (
              <BackOnTrack key={sanctionNotice.sanction.id} close={closeSanction} />
            ) : null
          }
          now={now}
          {...stepPoints(scale)}
          {...home}
          community={
            <CommunityCard
              card={community ? homeCommunityCard(community, now) : undefined}
              news={community ? homeNews(community, now) : []}
              now={now}
              vote={votePollAction}
            />
          }
          funFact={<FunFactCard facts={funFacts} />}
          completeProfile={
            <CompleteProfileCard
              ask={completeProfile.ask}
              firstPodium={completeProfile.firstPodium}
              outfit={completeProfile.outfit}
              pseudo={completeProfile.pseudo}
              search={findClubsAction}
              save={completeProfileAction}
              later={completeProfileLaterAction}
            />
          }
        />
        {suspended && notices}
      </div>
    </main>
  );
}
