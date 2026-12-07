import { getAdminAgenda, type AdminAgenda } from "@/application/admin-agenda";
import { getAppHealth } from "@/application/app-health";
import {
  getCompetitionReadiness,
  type CompetitionReadiness,
} from "@/application/competition-readiness";
import { listAdminActions, type AdminAction } from "@/application/list-admin-actions";
import { getGamePulse } from "@/application/game-pulse";
import { competitionDay, daysBetween } from "@/domain/competition";
import {
  createPublicSupabaseClient,
  createSupabaseAdminLogRepository,
  createSupabaseAthleteAdminRepository,
  createSupabaseClubAdminRepository,
  createSupabaseEventReader,
  createSupabaseFrenchTrackRepository,
  createSentryErrorCounter,
  createSupabaseGamePulseReader,
  createSupabaseJobRunReader,
  createSupabaseLeagueModerationRepository,
  createSupabaseMomentReactionRepository,
  createSupabaseProfileRepository,
  createSupabaseReadinessReader,
  createSupabaseResultBacklog,
  createSupabaseSuggestionRepository,
} from "@/infra";

import { currentCompetition, loadSeasonCutover } from "../../competition";
import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { DashboardView } from "./dashboard-view";
import { reportError } from "@/lib/report-error";

const text = messages.adminDashboard;
const DAY = 24 * 60 * 60 * 1000;

/** A failed block shows a dash instead of breaking the whole page. */
async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    reportError(error, "admin-dashboard");
    return null;
  }
}

/**
 * Back-office home (#379): the locks of the next 48 hours and what is left to do in every
 * competition (#1292), the game pulse (#1293), the next competition, the app health (#1294), the
 * log.
 */
export default async function AdminDashboardPage() {
  const { client, userId } = await adminOnly();
  const [competition, cutover] = await Promise.all([currentCompetition(), loadSeasonCutover()]);
  const now = new Date();
  const publicClient = createPublicSupabaseClient();
  // Sentry (#1294): the errors are counted with a read-only token (SENTRY_READ_TOKEN, scope
  // org:read, docs/sentry.md); without it, the line links to Sentry.
  const sentry = {
    token: process.env.SENTRY_READ_TOKEN,
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
  };
  const sentryUrl = sentry.org
    ? `https://${encodeURIComponent(sentry.org)}.sentry.io/issues/?environment=production&statsPeriod=24h`
    : "https://sentry.io/";
  const [profile, agenda, readiness, pulse, health, log] = await Promise.all([
    orNull(() => createSupabaseProfileRepository(client).find(userId)),
    orNull<AdminAgenda>(() =>
      getAdminAgenda({
        backlog: createSupabaseResultBacklog(publicClient),
        readiness: createSupabaseReadinessReader(publicClient),
        frenchTrack: createSupabaseFrenchTrackRepository(client),
        athletes: createSupabaseAthleteAdminRepository(client),
        clubs: createSupabaseClubAdminRepository(client),
        moderation: createSupabaseLeagueModerationRepository(client),
        feedReports: createSupabaseMomentReactionRepository(client),
        suggestions: createSupabaseSuggestionRepository(client),
      }).execute({ now, cutover }),
    ),
    orNull<CompetitionReadiness>(() =>
      getCompetitionReadiness({
        events: createSupabaseEventReader(publicClient),
        readiness: createSupabaseReadinessReader(publicClient),
      }).execute({ competitionSlug: competition.slug }),
    ),
    orNull(() => getGamePulse({ pulse: createSupabaseGamePulseReader(client) }).execute()),
    orNull(() =>
      getAppHealth({
        runs: createSupabaseJobRunReader(client),
        errors: createSentryErrorCounter(sentry),
      }).execute({ now }),
    ),
    orNull(() =>
      listAdminActions({ log: createSupabaseAdminLogRepository(client) }).execute({ filter: {} }),
    ),
  ]);
  const daysLeft = Math.ceil(
    (Date.parse(`${competition.startsOn}T00:00:00Z`) - now.getTime()) / DAY,
  );
  const recent: AdminAction[] = log?.actions.slice(0, 5) ?? [];
  // « jour n » while the current competition is under way.
  const today = competitionDay(now.toISOString());
  const day =
    today >= competition.startsOn && today <= competition.endsOn
      ? daysBetween(competition.startsOn, today) + 1
      : null;
  // Not counted when part of the list could not be read: « rien ne t'attend » would be wrong.
  const waiting =
    agenda && !agenda.partial ? agenda.todo.reduce((n, line) => n + line.count, 0) : null;

  return (
    <AdminShell title={text.title(profile?.pseudo ?? "")} section="dashboard" wide>
      <p className="-mt-2 text-sm text-muted-foreground">
        {text.subtitle(competition.name, day, waiting)}
      </p>
      <DashboardView
        competition={competition}
        daysLeft={daysLeft}
        now={now}
        agenda={agenda}
        readiness={readiness}
        pulse={pulse}
        health={health}
        sentryUrl={sentryUrl}
        recent={recent}
      />
    </AdminShell>
  );
}
