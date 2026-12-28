// Public entry point of the infra layer: the app imports from "@/infra" only.
export { createInMemoryEventReader } from "./in-memory/event-reader";
export { createSupabaseEventReader } from "./supabase/event-reader";
export { createPublicSupabaseClient } from "./supabase/client";
export { createInMemoryAuthService } from "./in-memory/auth-service";
export { createSupabaseAuthService } from "./supabase/auth-service";
export { createInMemoryProfileRepository } from "./in-memory/profile-repository";
export { createSupabaseProfileRepository } from "./supabase/profile-repository";
export { createInMemoryOutfitRepository } from "./in-memory/outfit-repository";
export { createSupabaseOutfitRepository } from "./supabase/outfit-repository";
export { createInMemoryNewAnimalRepository } from "./in-memory/new-animal-repository";
export { createSupabaseNewAnimalRepository } from "./supabase/new-animal-repository";
export { createInMemoryDemoAccounts } from "./in-memory/demo-accounts";
export { createServiceRoleClient, createSupabaseDemoAccounts } from "./supabase/demo-accounts";
export {
  createSessionClient,
  readCurrentUser,
  exchangeEmailLink,
  signOutSession,
  currentRefreshToken,
  restoreSession,
  type CookieAdapter,
  type CookieToSet,
  type CurrentUser,
} from "./supabase/session";
export {
  readSecondFactor,
  startSecondFactorEnrolment,
  verifySecondFactor,
  type SecondFactorEnrolment,
} from "./supabase/second-factor";
export {
  createInMemoryPerformanceStore,
  type PerformanceEventFixture,
} from "./in-memory/performance-repository";
export { createSupabasePerformanceRepository } from "./supabase/performance-repository";
export {
  createInMemoryManagerScoreStore,
  type ManagerScoreFixture,
} from "./in-memory/manager-score-repository";
export {
  createSupabaseManagerScoreRepository,
  createSupabaseManagerScoreRunRepository,
} from "./supabase/manager-score-repository";
export {
  createInMemoryManagerSeasonStore,
  type ManagerSeasonFixture,
} from "./in-memory/manager-season-repository";
export { createSupabaseManagerSeasonRepository } from "./supabase/manager-season-repository";
export {
  createInMemoryManagerDuelStore,
  type ManagerDuelFixture,
} from "./in-memory/manager-duel-repository";
export { createSupabaseManagerDuelRepository } from "./supabase/manager-duel-repository";
export {
  createInMemoryManagerHonoursStore,
  type ManagerHonoursFixture,
} from "./in-memory/manager-honours-repository";
export { createSupabaseManagerHonoursRepository } from "./supabase/manager-honours-repository";
export { createInMemoryTrophyStore, type TrophyFixture } from "./in-memory/trophy-repository";
export { createSupabaseTrophyRepository } from "./supabase/trophy-repository";
export {
  createSupabaseRewardsAdminReader,
  type WitnessPick,
} from "./supabase/rewards-admin-reader";
export {
  createInMemoryRankingExclusionStore,
  type RankingExclusionFixture,
} from "./in-memory/ranking-exclusion-repository";
export { createSupabaseRankingExclusionRepository } from "./supabase/ranking-exclusion-repository";
export { createInMemoryClubRankingSettingsStore } from "./in-memory/club-ranking-settings-repository";
export { createSupabaseClubRankingSettingsRepository } from "./supabase/club-ranking-settings-repository";
export { createInMemorySeasonStore } from "./in-memory/season-repository";
export { createSupabaseSeasonRepository } from "./supabase/season-repository";
export { createInMemoryLeagueStore } from "./in-memory/league-repository";
export { createSupabaseLeagueRepository } from "./supabase/league-repository";
export { createSupabaseLeagueModerationRepository } from "./supabase/league-moderation-repository";
export { createInMemoryManagerModerationStore } from "./in-memory/manager-league-moderation-repository";
export { createSupabaseManagerLeagueModerationRepository } from "./supabase/manager-league-moderation-repository";
export { createSupabaseManagerMercatoAdminRepository } from "./supabase/manager-mercato-admin-repository";
export { createInMemoryManagerMercatoAdminStore } from "./in-memory/manager-mercato-admin-repository";
export { createInMemoryRankingRepository } from "./in-memory/ranking-repository";
export { createSupabaseRankingRepository } from "./supabase/ranking-repository";
export { createInMemoryEveningRankingRepository } from "./in-memory/evening-ranking-repository";
export { createSupabaseEveningRankingRepository } from "./supabase/evening-ranking-repository";
export { createInMemoryRankingPageRepository } from "./in-memory/ranking-page-repository";
export { createSupabaseRankingPageRepository } from "./supabase/ranking-page-repository";
export { createInMemoryPointsStore } from "./in-memory/points-repository";
export { createSupabasePointsRepository } from "./supabase/points-repository";
export { createInMemoryRevealRepository } from "./in-memory/reveal-repository";
export { createSupabaseRevealRepository } from "./supabase/reveal-repository";
export { createInMemoryConsensusRepository } from "./in-memory/consensus-repository";
export { createSupabaseConsensusRepository } from "./supabase/consensus-repository";
export {
  createInMemoryFrenchTrackStore,
  type FrenchTrackEventFixture,
} from "./in-memory/frenchtrack-repository";
export { createSupabaseFrenchTrackRepository } from "./supabase/frenchtrack-repository";
export { createInMemoryReactionRepository } from "./in-memory/reaction-repository";
export { createSupabaseReactionRepository } from "./supabase/reaction-repository";
export {
  createInMemoryPredictionRepository,
  type PredictionEventFixture,
} from "./in-memory/prediction-repository";
export { createSupabasePredictionRepository } from "./supabase/prediction-repository";
export {
  createInMemoryStartListStore,
  type StartListAthleteFixture,
} from "./in-memory/start-list-repository";
export { createSupabaseStartListRepository } from "./supabase/start-list-repository";
export { createInMemoryAdminLogStore } from "./in-memory/admin-log-repository";
export { createSupabaseAdminLogRepository } from "./supabase/admin-log-repository";
export { createInMemoryAdminTeamStore } from "./in-memory/admin-team-repository";
export { createSupabaseAdminTeamRepository } from "./supabase/admin-team-repository";
export { createInMemoryGamePulseStore } from "./in-memory/game-pulse-reader";
export { createSupabaseGamePulseReader } from "./supabase/game-pulse-reader";
export { createInMemoryEveningStoryStore } from "./in-memory/evening-story-reader";
export { createSupabaseEveningStoryReader } from "./supabase/evening-story-reader";
export { createInMemoryJobRunStore } from "./in-memory/job-run-reader";
export { createSupabaseJobRunReader } from "./supabase/job-run-reader";
export { createInMemoryErrorCounter } from "./in-memory/error-counter";
export { createSentryErrorCounter } from "./sentry/error-counter";
export { createInMemoryAthleteReader } from "./in-memory/athlete-reader";
export { createSupabaseAthleteReader } from "./supabase/athlete-reader";
export { createInMemoryAthleteDirectory } from "./in-memory/athlete-directory";
export { createSupabaseAthleteDirectory } from "./supabase/athlete-directory";
export { createInMemoryDisciplineStore } from "./in-memory/discipline-repository";
export { createSupabaseDisciplineRepository } from "./supabase/discipline-repository";
export { createInMemoryDisciplineSheetStore } from "./in-memory/discipline-sheet-repository";
export { createSupabaseDisciplineSheetRepository } from "./supabase/discipline-sheet-repository";
export { createInMemoryAthleteAdminStore } from "./in-memory/athlete-admin-repository";
export { createSupabaseAthleteAdminRepository } from "./supabase/athlete-admin-repository";
export { createInMemoryCompetitionAdminStore } from "./in-memory/competition-admin-repository";
export { createSupabaseCompetitionAdminRepository } from "./supabase/competition-admin-repository";
export { createInMemoryProgramImportStore } from "./in-memory/program-import-repository";
export { createSupabaseProgramImportRepository } from "./supabase/program-import-repository";
export { createInMemoryOddsStore, type OddsEventFixture } from "./in-memory/odds-repository";
export { createSupabaseOddsRepository } from "./supabase/odds-repository";
export { createInMemoryScoringRuleStore } from "./in-memory/scoring-rule-repository";
export { createSupabaseScoringRuleRepository } from "./supabase/scoring-rule-repository";
export { createSupabaseCompetitionEditRepository } from "./supabase/competition-edit-repository";
export {
  createInMemoryClubDirectory,
  type ClubFixture,
  type InMemoryClubDirectory,
} from "./in-memory/club-directory";
export { createInMemoryPlayerDetailsRepository } from "./in-memory/player-details-repository";
export { createSupabasePlayerDetailsRepository } from "./supabase/player-details-repository";
export {
  createInMemoryFamilyRankingRepository,
  type InMemoryFamilyRankingRepository,
} from "./in-memory/family-ranking-repository";
export { createSupabaseFamilyRankingRepository } from "./supabase/family-ranking-repository";
export { createInMemoryProfileReminderRepository } from "./in-memory/profile-reminder-repository";
export { createSupabaseProfileReminderRepository } from "./supabase/profile-reminder-repository";
export { createInMemoryConsentRepository } from "./in-memory/consent-repository";
export { createSupabaseConsentRepository } from "./supabase/consent-repository";
export { createInMemorySuggestionStore } from "./in-memory/suggestion-repository";
export { createSupabaseSuggestionRepository } from "./supabase/suggestion-repository";
export { createSupabaseClubDirectory } from "./supabase/club-directory";
export { createInMemoryEmailChangeService } from "./in-memory/email-change-service";
export { createSupabaseEmailChangeService } from "./supabase/email-change-service";
export { createInMemoryPlayerStore } from "./in-memory/player-moderation-repository";
export { createSupabasePlayerModerationRepository } from "./supabase/player-moderation-repository";
export { createInMemoryClubAdminStore } from "./in-memory/club-admin-repository";
export { createSupabaseClubAdminRepository } from "./supabase/club-admin-repository";
export { createInMemoryClubNoticeStore } from "./in-memory/club-notice-repository";
export { createSupabaseClubNoticeRepository } from "./supabase/club-notice-repository";
export { createInMemoryReportQueue } from "./in-memory/report-queue-repository";
export { createSupabaseReportQueueRepository } from "./supabase/report-queue-repository";
export { createInMemoryPseudoReportStore } from "./in-memory/pseudo-report-repository";
export { createSupabasePseudoReportRepository } from "./supabase/pseudo-report-repository";
export { createInMemorySanctionStore } from "./in-memory/sanction-repository";
export { createSupabaseSanctionRepository } from "./supabase/sanction-repository";
export { createInMemoryPushSubscriptionStore } from "./in-memory/push-subscription-repository";
export { createSupabasePushSubscriptionRepository } from "./supabase/push-subscription-repository";
export { createInMemoryProgramAlertStore } from "./in-memory/program-alert-repository";
export { createSupabaseProgramAlertRepository } from "./supabase/program-alert-repository";
export { createInMemoryReminderSettingsStore } from "./in-memory/reminder-settings-repository";
export { createSupabaseReminderSettingsRepository } from "./supabase/reminder-settings-repository";
export { createInMemoryReadinessStore } from "./in-memory/readiness-reader";
export { createSupabaseReadinessReader } from "./supabase/readiness-reader";
export { createInMemoryEventCancellationRepository } from "./in-memory/event-cancellation-repository";
export { createSupabaseEventCancellationRepository } from "./supabase/event-cancellation-repository";
export { createInMemoryResultBacklog } from "./in-memory/result-backlog";
export { createSupabaseResultBacklog } from "./supabase/result-backlog";
export { createInMemoryEventPredictionCounter } from "./in-memory/event-prediction-counter";
export { createSupabaseEventPredictionCounter } from "./supabase/event-prediction-counter";
export { createInMemoryManagerRuleStore } from "./in-memory/manager-rule-repository";
export { createSupabaseManagerRuleRepository } from "./supabase/manager-rule-repository";
export { createInMemoryExpressEveningStore } from "./in-memory/express-evening-repository";
export { createSupabaseExpressEveningRepository } from "./supabase/express-evening-repository";
export { createInMemoryExpressTeamStore } from "./in-memory/express-team-repository";
export { createSupabaseExpressTeamRepository } from "./supabase/express-team-repository";
export { createInMemoryManagerLeagueStore } from "./in-memory/manager-league-repository";
export { createSupabaseManagerLeagueRepository } from "./supabase/manager-league-repository";
export { createInMemoryManagerReplacementStore } from "./in-memory/manager-replacement-repository";
export { createSupabaseManagerReplacementRepository } from "./supabase/manager-replacement-repository";
export { createInMemoryManagerCatalogue } from "./in-memory/manager-catalogue-repository";
export { createSupabaseManagerCatalogue } from "./supabase/manager-catalogue-repository";
export { createInMemoryManagerBidStore } from "./in-memory/manager-bid-repository";
export { createSupabaseManagerBids } from "./supabase/manager-bid-repository";
export { createSupabaseManagerDrafts } from "./supabase/manager-draft-repository";
export { createSupabaseManagerReveals } from "./supabase/manager-reveal-repository";
export { createInMemoryManagerLineupStore } from "./in-memory/manager-lineup-repository";
export { createSupabaseManagerLineups } from "./supabase/manager-lineup-repository";
export { createInMemoryBadgeLevelStore } from "./in-memory/badge-level-repository";
export { createSupabaseBadgeLevelRepository } from "./supabase/badge-level-repository";
export {
  createInMemoryMySeasonReader,
  type InMemorySeasonWorld,
} from "./in-memory/my-season-reader";
export { createSupabaseMySeasonReader } from "./supabase/my-season-reader";
export {
  createInMemoryMyFinalsReader,
  type InMemoryFinalsWorld,
} from "./in-memory/my-finals-reader";
export { createSupabaseMyFinalsReader } from "./supabase/my-finals-reader";
export { createInMemoryFunFactStore } from "./in-memory/fun-fact-repository";
export { createSupabaseFunFactRepository } from "./supabase/fun-fact-repository";
export { createInMemoryChampionshipHome } from "./in-memory/championship-home-repository";
export { createSupabaseChampionshipHomeRepository } from "./supabase/championship-home-repository";
export { createInMemoryPentathlonAdminStore } from "./in-memory/pentathlon-admin-repository";
export { createSupabasePentathlonAdminRepository } from "./supabase/pentathlon-admin-repository";
export { createInMemoryNationalTeamAdminStore } from "./in-memory/national-team-admin-repository";
export { createSupabaseNationalTeamAdminRepository } from "./supabase/national-team-admin-repository";
export { createInMemoryNationalTeamStore } from "./in-memory/national-team-repository";
export { createSupabaseNationalSelectionRepository } from "./supabase/national-selection-repository";
export { createSupabaseNationalTeamRepository } from "./supabase/national-team-repository";
export { createInMemoryPentathlonAnswersStore } from "./in-memory/pentathlon-answers-repository";
export { createSupabasePentathlonAnswersRepository } from "./supabase/pentathlon-answers-repository";
export { createInMemoryPentathlonStore } from "./in-memory/pentathlon-repository";
export { createSupabasePentathlonRepository } from "./supabase/pentathlon-repository";
export {
  createInMemoryLeagueMomentStore,
  type MomentEventFixture,
} from "./in-memory/league-moment-repository";
export { createSupabaseLeagueMomentRepository } from "./supabase/league-moment-repository";
export { createInMemoryAdminPushStore } from "./in-memory/admin-push-repository";
export {
  createSupabaseAdminPushRepository,
  createSupabasePushOpenRepository,
} from "./supabase/admin-push-repository";
export { createInMemoryCommunityStore } from "./in-memory/community-repository";
export { createSupabaseCommunityRepository } from "./supabase/community-repository";
export { createInMemoryMomentReactionStore } from "./in-memory/moment-reaction-repository";
export { createSupabaseMomentReactionRepository } from "./supabase/moment-reaction-repository";
export { createInMemoryManagerFeedStore } from "./in-memory/manager-feed-repository";
export { createSupabaseManagerFeedRepository } from "./supabase/manager-feed-repository";
export { createInMemoryPredictionLeagueRepository } from "./in-memory/prediction-league-repository";
export { createSupabasePredictionLeagueRepository } from "./supabase/prediction-league-repository";
export { createInMemoryLeagueJokerStore } from "./in-memory/league-joker-repository";
export { createSupabaseLeagueJokerRepository } from "./supabase/league-joker-repository";
export { createInMemoryManagerJokerStore } from "./in-memory/manager-joker-repository";
export { createSupabaseManagerJokerRepository } from "./supabase/manager-joker-repository";
export {
  createInMemoryWikidataSource,
  type InMemoryWikidataSource,
} from "./in-memory/wikidata-source";
export { createWikidataSource } from "./wikidata/wikidata-source";
export {
  createInMemoryWikidataAthleteStore,
  type InMemoryAthleteRecord,
  type InMemoryWikidataAthleteStore,
} from "./in-memory/wikidata-athlete-store";
export { createSupabaseWikidataAthleteStore } from "./supabase/wikidata-athlete-store";
export {
  createInMemoryWorldAthleticsAthleteStore,
  createInMemoryWorldAthleticsSource,
  type InMemorySurfaceRecord,
  type InMemoryWorldAthleticsAthleteStore,
} from "./in-memory/world-athletics";
export { createSupabaseWorldAthleticsAthleteStore } from "./supabase/world-athletics-athlete-store";
export {
  createWorldAthleticsSource,
  worldAthleticsPageUrl,
} from "./world-athletics/world-athletics-source";
export { createInMemoryWelcomeTourRepository } from "./in-memory/welcome-tour-repository";
export { createSupabaseWelcomeTourRepository } from "./supabase/welcome-tour-repository";
export { createInMemoryMyPredictionsStore } from "./in-memory/my-predictions-reader";
export { createSupabaseMyPredictionsReader } from "./supabase/my-predictions-reader";
export { createInMemoryRaceHistoryStore } from "./in-memory/race-history-repository";
export { createSupabaseRaceHistoryRepository } from "./supabase/race-history-repository";
export { createInMemoryDocumentReader, fakePdf } from "./in-memory/document-reader";
export { createPdfDocumentReader } from "./pdf/document-reader";
export { createInMemoryPodcastFeed, createInMemoryPodcastProposalStore } from "./in-memory/podcast";
export { createSupabasePodcastProposalRepository } from "./supabase/podcast-proposals";
export { createHttpPodcastFeed } from "./podcast/podcast-feed";
export { createInMemoryGameMomentStore } from "./in-memory/game-moment-repository";
export { createSupabaseGameMomentRepository } from "./supabase/game-moment-repository";
