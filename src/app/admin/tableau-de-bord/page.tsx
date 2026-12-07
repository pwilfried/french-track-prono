import { getAdminAgenda, type AdminAgenda } from "@/application/admin-agenda";
import {
  getCompetitionReadiness,
  type CompetitionReadiness,
} from "@/application/competition-readiness";
import { listAdminActions, type AdminAction } from "@/application/list-admin-actions";
import { listAdminPlayers } from "@/application/player-moderation";
import { playerStats } from "@/domain/admin-dashboard";
import { competitionDay, daysBetween } from "@/domain/competition";
import {
  createPublicSupabaseClient,
  createSupabaseAdminLogRepository,
  createSupabaseAthleteAdminRepository,
  createSupabaseClubAdminRepository,
  createSupabaseEventReader,
  createSupabaseFrenchTrackRepository,
  createSupabaseLeagueModerationRepository,
  createSupabaseMomentReactionRepository,
  createSupabasePlayerModerationRepository,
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
 * competition (#1292), the players, the next competition, the log.
 */
export default async function AdminDashboardPage() {
  const { client, userId } = await adminOnly();
  const [competition, cutover] = await Promise.all([currentCompetition(), loadSeasonCutover()]);
  const now = new Date();
  const publicClient = createPublicSupabaseClient();
  const [profile, agenda, readiness, players, log] = await Promise.all([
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
    orNull(() =>
      listAdminPlayers({ players: createSupabasePlayerModerationRepository(client) }).execute(),
    ),
    orNull(() =>
      listAdminActions({ log: createSupabaseAdminLogRepository(client) }).execute({ filter: {} }),
    ),
  ]);
  const stats = players ? playerStats(players, now) : null;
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
        stats={stats}
        recent={recent}
      />
    </AdminShell>
  );
}
