import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import {
  getLeagueFile,
  type AdminLeagueMember,
  type LeagueFile,
} from "@/application/league-moderation";
import { StatTiles } from "@/components/admin/stat-tiles";
import { ErrorNotice } from "@/components/error-notice";
import { SECTION_TITLE } from "@/components/game/section-title";
import { daysBetween, parisDay } from "@/domain/competition";
import { createSupabaseLeagueModerationRepository, createSupabaseRankingRepository } from "@/infra";

import { currentCompetitionDay, loadCompetitions, loadSeasonCutover } from "../../../competition";
import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { dayLabel, sinceLabel } from "../../joueurs/rows";
import { ReportsCard } from "../../signalements/reports-card";
import { fileHref, listHref, listStateOf } from "../list-state";
import {
  LeagueActions,
  LeagueHandoverPanel,
  LeagueMembers,
  OfficialLeaguePanel,
} from "./league-actions";

const text = messages.adminLeagues.file;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The file of a prediction league (#1326, mock-up boards/1323): its figures, a new admin ready to
 * be named when the one in place does not come any more, the official league's switch for a public
 * one (#1327), its members, then what the admin can do.
 */
export default async function AdminLeaguePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { client, userId } = await adminOnly();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const state = listStateOf(await searchParams);
  const back = { href: listHref(state), label: text.back };

  let file: LeagueFile;
  try {
    const [{ coming, past }, cutover] = await Promise.all([
      loadCompetitions(),
      loadSeasonCutover(),
    ]);
    file = await getLeagueFile({
      moderation: createSupabaseLeagueModerationRepository(client),
      ranking: createSupabaseRankingRepository(client),
    }).execute({
      leagueId: id,
      competitions: [...coming, ...past],
      today: currentCompetitionDay(),
      cutover,
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    return (
      <AdminShell title={text.back} back={back} section="leagues">
        <ErrorNotice
          retryHref={fileHref(id, state)}
          message={messages.errors.LEAGUES_UNAVAILABLE}
        />
      </AdminShell>
    );
  }

  const now = new Date();
  const daysSince = (iso: string) => daysBetween(parisDay(iso), parisDay(now.toISOString()));
  const activity = (m: AdminLeagueMember) =>
    m.idle
      ? text.inactive(daysSince(m.lastActiveAt))
      : text.active(sinceLabel(m.lastActiveAt, now));
  const active = file.members.filter((m) => !m.idle).length;
  const { handover } = file;
  return (
    <AdminShell
      title={file.name}
      back={back}
      section="leagues"
      kicker={text.kicker(file.isPublic, dayLabel(file.createdAt), file.closed)}
    >
      <StatTiles
        stats={[
          { value: String(file.members.length), label: text.stats.members(file.members.length) },
          { value: String(active), label: text.stats.active(active) },
          { value: String(file.jokers), label: text.stats.jokers(file.jokers) },
        ]}
      />
      <LeagueHandoverPanel
        leagueId={id}
        handover={
          handover && {
            admin: handover.admin.pseudo,
            days: daysSince(handover.admin.lastActiveAt),
            since: dayLabel(handover.admin.lastActiveAt),
            heirs: handover.heirs.map((m) => ({
              id: m.userId,
              pseudo: m.pseudo,
              activity: m.predictions > 0 ? text.handover.predictions(m.predictions) : activity(m),
            })),
          }
        }
      />
      {(file.isOfficial || (file.isPublic && !file.closed)) && (
        <OfficialLeaguePanel
          leagueId={id}
          official={file.isOfficial}
          asPlayer={file.isOfficial && !file.members.some((m) => m.userId === userId)}
        />
      )}
      <ReportsCard count={file.reports} playerId={file.members.find((m) => m.isOwner)?.userId} />
      <LeagueMembers
        leagueId={id}
        members={file.members.map((m) => ({
          id: m.userId,
          pseudo: m.pseudo,
          bib: m.outfit,
          isAdmin: m.isOwner,
          rank: m.rank,
          points: m.points,
          detail: [m.isOwner && text.admin, m.suspended && text.suspended, activity(m)]
            .filter(Boolean)
            .join(", "),
        }))}
      />
      <section className="flex flex-col gap-2">
        <h2 className={SECTION_TITLE}>{text.competitions}</h2>
        <p className="text-sm">
          {file.competitions.length > 0 ? file.competitions.join(", ") : text.noCompetition}
        </p>
      </section>
      <LeagueActions league={{ id, name: file.name, closed: file.closed }} />
    </AdminShell>
  );
}
