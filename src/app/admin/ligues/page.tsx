import { UseCaseError } from "@/application/errors";
import { listAdminLeagues, type AdminLeague } from "@/application/league-moderation";
import {
  listAdminManagerLeagues,
  type AdminManagerLeague,
} from "@/application/manager-league-moderation";
import { listMomentReports, type MomentReport } from "@/application/moment-reactions";
import { ErrorNotice } from "@/components/error-notice";
import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";
import { TIME_ZONE } from "@/domain/competition";
import {
  createSupabaseLeagueModerationRepository,
  createSupabaseManagerLeagueModerationRepository,
  createSupabaseMomentReactionRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { FeedReports } from "./feed-reports";
import { LeaguesAdmin, type LeagueRow } from "./leagues-admin";
import { ManagerLeaguesAdmin, type ManagerLeagueRow } from "./manager-leagues-admin";

const text = messages.adminLeagues;
const managerText = messages.adminManagerLeagues;
const day = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});
const dayTime = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

const PANEL = "admin-leagues-panel";
const TAB_PREFIX = "admin-leagues-tab";

async function attempt<T>(read: () => Promise<T>): Promise<T | "error"> {
  try {
    return await read();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return "error";
  }
}

const stateLabel = (league: AdminManagerLeague) => {
  const state = league.state;
  if (state.kind === "waiting") return managerText.state.waiting;
  if (state.kind === "season") return managerText.state.season;
  if (state.kind === "over") return managerText.state.over(day.format(new Date(state.endedAt)));
  return managerText.state.mercato(state.round, dayTime.format(new Date(state.roundEndsAt)));
};

/**
 * Back-office « Ligues » (#321, #383): two tabs in the URL (#1213). 🎯 Pronos: every league, the
 * reported ones first; above them, the reported reactions and messages of the feeds (#672).
 * 🏃 Manager: every Manager league with where its mercato or season stands.
 */
export default async function AdminLeaguesPage({
  searchParams,
}: {
  searchParams: Promise<{ jeu?: string }>;
}) {
  const { client } = await adminOnly();
  const tab = (await searchParams).jeu === "manager" ? "manager" : "predictions";
  const tabs = [
    { id: "predictions", label: text.tabs.predictions, href: "/admin/ligues" },
    { id: "manager", label: text.tabs.manager, href: "/admin/ligues?jeu=manager" },
  ] as const;

  return (
    <AdminShell title={text.title} section="leagues" wide>
      <ViewTabs
        label={text.tabsLabel}
        tabs={tabs}
        selected={tab}
        idPrefix={TAB_PREFIX}
        panelId={PANEL}
      />
      <div
        id={PANEL}
        {...tabPanelProps(tabs.length, TAB_PREFIX, tab)}
        className="flex flex-col gap-4"
      >
        {tab === "manager" ? (
          <ManagerPanel client={client} />
        ) : (
          <PredictionsPanel client={client} />
        )}
      </div>
    </AdminShell>
  );
}

type Client = Awaited<ReturnType<typeof adminOnly>>["client"];

async function PredictionsPanel({ client }: { client: Client }) {
  const [leagues, feedReports] = await Promise.all([
    attempt<AdminLeague[]>(() =>
      listAdminLeagues({
        moderation: createSupabaseLeagueModerationRepository(client),
      }).execute(),
    ),
    attempt<MomentReport[]>(() =>
      listMomentReports({
        reactions: createSupabaseMomentReactionRepository(client),
      }).execute(),
    ),
  ]);
  const rows: LeagueRow[] =
    leagues === "error"
      ? []
      : leagues.map((league) => ({
          ...league,
          createdLabel: day.format(new Date(league.createdAt)),
        }));

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {leagues === "error"
          ? text.subtitle
          : text.summary(
              rows.length,
              rows.filter((l) => l.isPublic).length,
              rows.filter((l) => l.reportCount > 0).length,
            )}
      </p>
      {feedReports === "error" ? (
        <ErrorNotice retryHref="/admin/ligues" message={messages.errors.LEAGUES_UNAVAILABLE} />
      ) : (
        <FeedReports reports={feedReports} />
      )}
      {leagues === "error" ? (
        <ErrorNotice retryHref="/admin/ligues" message={messages.errors.LEAGUES_UNAVAILABLE} />
      ) : (
        <LeaguesAdmin leagues={rows} />
      )}
    </>
  );
}

async function ManagerPanel({ client }: { client: Client }) {
  const leagues = await attempt(() =>
    listAdminManagerLeagues({
      manager: createSupabaseManagerLeagueModerationRepository(client),
    }).execute(),
  );
  if (leagues === "error")
    return (
      <ErrorNotice
        retryHref="/admin/ligues?jeu=manager"
        message={messages.errors.LEAGUES_UNAVAILABLE}
      />
    );
  const rows: ManagerLeagueRow[] = leagues.map((league) => ({
    ...league,
    createdLabel: day.format(new Date(league.createdAt)),
    stateLabel: stateLabel(league),
  }));
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {managerText.summary(
          rows.length,
          rows.filter((l) => l.state.kind === "mercato").length,
          rows.filter((l) => l.state.kind === "season").length,
        )}
      </p>
      <ManagerLeaguesAdmin leagues={rows} />
    </>
  );
}
