import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getClubNotices } from "@/application/club-notices";
import { getMyBadges } from "@/application/get-my-badges";
import { getProfile } from "@/application/get-profile";
import { listEvents } from "@/application/list-events";
import { getPlayerDetails } from "@/application/player-details";
import { getMySeason } from "@/application/get-my-season";
import { getMyManagerHonours } from "@/application/manager-honours";
import { getNewAnimals } from "@/application/new-animals";
import { getMyPersonalBests } from "@/application/personal-bests";
import { getNewTrophies, getTrophyShowcase } from "@/application/trophies";
import { rankingHref } from "@/components/leaderboard/ranking-href";
import { AnimalUnlock } from "@/components/profile/animal-unlock";
import { AthleteCard } from "@/components/profile/athlete-card";
import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";
import { BadgeCelebration } from "@/components/profile/badge-celebration";
import { BadgeGrid } from "@/components/profile/badge-grid";
import { ProfileStart } from "@/components/profile/profile-start";
import { TrackHero } from "@/components/profile/track-hero";
import { TrophyCelebration } from "@/components/profile/trophy-celebration";
import { TrophyShowcase } from "@/components/profile/trophy-showcase";
import { ClubNotices } from "@/components/account/club-notices";
import { SeasonPicker, SeasonWithoutPoints } from "@/components/leaderboard/season-picker";
import { BestShot, SeasonTiles } from "@/components/profile/season-blocks";
import { SeasonCurve } from "@/components/profile/season-curve";
import { BandPoints } from "@/components/band/band-points";
import { PersonalBestEntry } from "@/components/personal-bests/personal-best-entry";
import { openFinals } from "@/domain/home";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import { ALL_SEASONS, seasonName, seasonToSee } from "@/domain/season";
import { trophyKey } from "@/domain/trophies";
import {
  createSupabaseClubNoticeRepository,
  createSupabaseManagerHonoursRepository,
  createSupabaseMyFinalsReader,
  createSupabaseNewAnimalRepository,
  createSupabaseOutfitRepository,
  createSupabasePlayerDetailsRepository,
  createSupabaseTrophyRepository,
} from "@/infra";

import { currentCompetition, loadCompetitions, seasonCompetitionSlugs } from "../competition";
import { messages } from "../messages.fr";
import { getCurrentUser, getSessionClient, getSessionOutfit, getSessionProfiles } from "../session";
import { keepAnimalAction, wearAnimalAction } from "./animal-actions";
import { markBadgesSeenAction } from "./badge-actions";
import { badgePorts } from "./badge-ports";
import { playerSeason } from "./player-season";
import { markTrophiesSeenAction } from "./trophy-actions";
import { publicEventReader } from "../public-data";
import { readOr } from "../read-or";
import { mySeasonsWithPoints, playerRankingSeason } from "../season-places";
import { mySeasonPlacesAction } from "../season-places-action";
import { ChevronRight, Gear } from "@/components/game/icons";
import { SECTION_TITLE } from "@/components/game/section-title";

const PROFILE_VIEWS = ["saison", "badges", "vitrine"] as const;

/**
 * The season and the badges over every competition, from one read of the season (#1853); each
 * use case on its own, so one that fails only hides its own block (#763).
 */
async function loadSeason(userId: string, asked: string | undefined) {
  const { coming, past } = await loadCompetitions();
  // The season chosen in the picker, or the total of all seasons, else the only season where the
  // player has points (#1963); the badges and the animal stay those of the default season.
  const choice = await playerRankingSeason([...coming, ...past], asked);
  const client = await getSessionClient();
  const readSeason = async (season?: readonly number[]) =>
    readOr(
      "profile season",
      getMySeason({ season: playerSeason(client) }).execute({
        userId,
        competitionSlugs: await seasonCompetitionSlugs(season),
      }),
      null,
    );
  const [season, shown, badges] = await Promise.all([
    readSeason(),
    choice.asked === ALL_SEASONS || choice.season !== choice.offered[0]?.season
      ? readSeason(choice.added)
      : null,
    readOr(
      "profile badges",
      getMyBadges(badgePorts(client)).execute({
        userId,
        competitionSlugs: await seasonCompetitionSlugs(),
      }),
      null,
    ),
  ]);
  return { season, shown: shown ?? season, badges, choice };
}

/** The next open final of the current competition, for the card of a new profile (#799). */
async function nextOpenFinal() {
  const competition = await currentCompetition();
  const events = await readOr(
    "profile next final",
    listEvents({ events: publicEventReader() }).execute({ competitionSlug: competition.slug }),
    [],
  );
  return openFinals(events, new Set(), new Date())[0] ?? null;
}

/** The animals to announce and what the player wears (#2586); null when there is none. */
async function loadUnlock(userId: string, client: SupabaseClient) {
  const animals = await getNewAnimals({
    newAnimals: createSupabaseNewAnimalRepository(client),
  }).execute();
  if (animals.length === 0) return null;
  const outfits = createSupabaseOutfitRepository(client);
  const [outfit, unlocks] = await Promise.all([outfits.find(userId), outfits.myUnlocks()]);
  return outfit && { animals, outfit, owned: unlocks.animals.length };
}

/**
 * The Profile tab (#768, #1138): the player on the track and their athlete card (#2582), then three tabs kept in the URL (`?vue=`):
 * the season, the badges, the showcase of trophies.
 */
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ enregistre?: string; email?: string; vue?: string; saison?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil")}`);

  const client = await getSessionClient();
  const profile = await getProfile({ profiles: await getSessionProfiles() }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent("/profil")}`);
  const params = await searchParams;
  const [
    { season, shown, badges, choice },
    details,
    clubNotices,
    honours,
    shelves,
    newTrophies,
    personalBests,
    outfit,
    unlock,
  ] = await Promise.all([
    loadSeason(user.userId, params.saison),
    readOr(
      "profile details",
      getPlayerDetails({ details: createSupabasePlayerDetailsRepository(client) }).execute({
        userId: user.userId,
      }),
      null,
    ),
    readOr(
      "club notices",
      getClubNotices({ notices: createSupabaseClubNoticeRepository(client) }).execute(),
      [],
    ),
    readOr(
      "manager honours",
      getMyManagerHonours({
        honours: createSupabaseManagerHonoursRepository(client),
        userId: user.userId,
      }).execute(),
      [],
    ),
    readOr(
      "trophies",
      getTrophyShowcase({ trophies: createSupabaseTrophyRepository(client) }).execute({
        userId: user.userId,
      }),
      null,
    ),
    readOr(
      "new trophies",
      getNewTrophies({ trophies: createSupabaseTrophyRepository(client) }).execute({
        userId: user.userId,
      }),
      [],
    ),
    readOr(
      "personal bests",
      getMyPersonalBests({ finals: createSupabaseMyFinalsReader(client) }).execute(),
      null,
    ),
    getSessionOutfit(profile),
    readOr("new animals", loadUnlock(user.userId, client), null),
  ]);
  const notice = params.email
    ? messages.changeEmail.done
    : params.enregistre
      ? messages.editProfile.saved
      : null;

  const text = messages.profile;
  const animal = season?.animal ?? null;
  // The season shown (#1963): the default one, or the one chosen in the picker.
  const otherShown = shown !== season;
  const shownEmpty = shown !== null && shown.stats.curve.length === 0;
  // A season shown without any point: the newest other season where the player has some (#1963).
  const seasons = choice.offered.map((o) => o.season);
  const elsewhere =
    shownEmpty && choice.asked !== ALL_SEASONS
      ? seasonToSee(choice.season, seasons, await mySeasonsWithPoints(seasons))
      : null;
  // Before the first computed event, one card instead of a wall of empty boxes (#799); also for a
  // season chosen without points while no other season has any.
  const starting =
    season !== null &&
    season.stats.curve.length === 0 &&
    elsewhere === null &&
    (!otherShown || shownEmpty);
  const final = starting ? await nextOpenFinal() : null;
  const hasTrophies = shelves !== null && shelves.length > 0;
  // A new player sees no tabs, unless a trophy was already awarded: then the showcase is theirs.
  const showTabs = !starting || hasTrophies || honours.length > 0;
  const view = PROFILE_VIEWS.find((v) => v === params.vue) ?? PROFILE_VIEWS[0];
  const seasonHref = (s: number | typeof ALL_SEASONS) => `/profil?saison=${s}`;
  const seasonOptions = choice.offered.map((o) => ({ ...o, href: seasonHref(o.season) }));
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col pb-6 sm:pt-4">
        {/* Above the track: the player lands here after saving, and must see it. */}
        {notice ? (
          <p role="status" className="m-4 rounded-card bg-muted p-4 font-semibold">
            {notice}
          </p>
        ) : null}
        <TrackHero
          outfit={outfit}
          title={messages.settings.profileTitle}
          action={
            <Link
              href="/profil/reglages"
              aria-label={messages.settings.open}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-game-card text-game-ink ring-1 ring-game-line focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
            >
              <Gear className="size-6" />
            </Link>
          }
        />
        <AthleteCard
          pseudo={profile.pseudo}
          animal={animal}
          club={details?.club?.validated ? details.club.name : null}
          figures={
            shown && !starting && !shownEmpty
              ? { points: shown.points, rank: shown.rank, players: shown.players }
              : null
          }
          newPlayer={starting && !showTabs && outfit.animal === "lievre"}
        />
        <div className="flex flex-col gap-5 px-4 pt-5">
          <SeasonPicker
            seasons={seasonOptions}
            shown={choice.asked === ALL_SEASONS ? ALL_SEASONS : choice.season}
            all={{ href: seasonHref(ALL_SEASONS) }}
            places={mySeasonPlacesAction}
          />
          <ClubNotices notices={clubNotices} />
          <TrophyCelebration trophies={newTrophies} onSeen={markTrophiesSeenAction} />
          {badges && <BadgeCelebration raised={badges.raised} onSeen={markBadgesSeenAction} />}
          {/* After the trophies: one full screen at a time. */}
          <AnimalUnlock
            animals={newTrophies.length === 0 ? (unlock?.animals ?? []) : []}
            outfit={unlock?.outfit ?? DEFAULT_OUTFIT}
            owned={unlock?.owned ?? 1}
            wear={wearAnimalAction}
            keep={keepAnimalAction}
          />
          {/* A new player reads their first prediction before anything else (#2582). */}
          {season && starting && !showTabs && (
            <ProfileStart predictions={season.stats.predictions} final={final} />
          )}
          {personalBests && (
            <PersonalBestEntry count={personalBests.bests.length} latest={personalBests.latest} />
          )}
          {showTabs && (
            <>
              <ViewTabs
                label={text.tabsLabel}
                tabs={PROFILE_VIEWS.map((v) => ({
                  id: v,
                  label: text.tabs[v],
                  href:
                    v !== "saison"
                      ? `/profil?vue=${v}`
                      : choice.asked !== undefined
                        ? seasonHref(choice.asked)
                        : "/profil",
                }))}
                selected={view}
                idPrefix="vue"
                panelId="profil-vue"
                tone="game"
              />
              <div
                id="profil-vue"
                {...tabPanelProps(PROFILE_VIEWS.length, "vue", view)}
                className="flex flex-col gap-5"
              >
                {view === "saison" &&
                  (season && shown ? (
                    starting ? (
                      <ProfileStart predictions={season.stats.predictions} final={final} />
                    ) : elsewhere !== null ? (
                      // A season without any point: to the season where the player has some.
                      <SeasonWithoutPoints
                        shown={choice.season}
                        withPoints={{ season: elsewhere, href: seasonHref(elsewhere) }}
                        body={messages.seasonChoice.noPointsMine(seasonName(elsewhere))}
                      />
                    ) : (
                      <>
                        <SeasonTiles stats={shown.stats} />
                        <BandPoints
                          band={shown.band}
                          animal={shown.animal}
                          toReach={shown.toReach}
                        />
                        <SeasonCurve curve={shown.stats.curve} average={shown.average} />
                        <BestShot best={shown.stats.bestShot} animal={shown.animal} />
                        {/* All my predictions live next to the game (#1347). */}
                        <div className="flex flex-col rounded-card bg-game-card ring-1 ring-game-line">
                          <Link
                            href="/mes-pronos"
                            className="flex min-h-12 items-center justify-between px-4 font-bold"
                          >
                            {messages.myPredictions.profileLink}
                            <ChevronRight className="size-5 shrink-0" />
                          </Link>
                          {/* The club ranking lives in the rankings tab (#1132): one way to see it. */}
                          {details?.club?.validated && (
                            <Link
                              href={rankingHref("general", { clubs: true })}
                              className="flex min-h-12 items-center justify-between gap-3 border-t border-game-inset px-4 py-2 font-bold"
                            >
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                {text.clubRanking}
                                <span className="sr-only">, {details.club.name}</span>
                              </span>
                              <ChevronRight className="size-5 shrink-0" />
                            </Link>
                          )}
                        </div>
                      </>
                    )
                  ) : (
                    <Unavailable />
                  ))}
                {view === "badges" &&
                  (badges ? <BadgeGrid progress={badges.progress} /> : <Unavailable />)}
                {view === "vitrine" && (
                  <>
                    {shelves ? (
                      <TrophyShowcase shelves={shelves} fresh={newTrophies.map(trophyKey)} />
                    ) : (
                      <Unavailable />
                    )}
                    {honours.length > 0 && <Honours honours={honours} />}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function Unavailable() {
  return (
    <p className="rounded-card bg-game-card p-4 text-sm text-game-ink-soft ring-1 ring-game-line">
      {messages.profile.unavailable}
    </p>
  );
}

/** « Palmarès Manager »: the finished manager seasons, the champion on gold. */
function Honours({
  honours,
}: {
  honours: {
    leagueId: string;
    leagueName: string;
    champion: boolean;
    rank: number;
    players: number;
  }[];
}) {
  return (
    <section aria-labelledby="honours" className="flex flex-col gap-2">
      <h2 id="honours" className={SECTION_TITLE}>
        {messages.managerSeasonEnd.honoursTitle}
      </h2>
      <ul aria-labelledby="honours" className="flex flex-col gap-1.5">
        {honours.map((h) => (
          <li key={h.leagueId}>
            <Link
              href={`/manager/${h.leagueId}/fin-de-saison`}
              className={`flex min-h-12 items-center justify-between gap-3 rounded-card border px-4 py-2 font-semibold ${h.champion ? "border-transparent bg-game-gold text-game-night" : "border-game-line bg-game-card"}`}
            >
              <span className="min-w-0 break-words">{h.leagueName}</span>
              <span className="shrink-0 font-game text-lg font-black">
                {messages.managerSeasonEnd.honourPlace(h.champion, h.rank, h.players)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
