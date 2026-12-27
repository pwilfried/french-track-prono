import { UseCaseError } from "@/application/errors";
import { listAdminLeagues, type AdminLeague } from "@/application/league-moderation";
import {
  listAdminManagerLeagues,
  type AdminManagerLeague,
} from "@/application/manager-league-moderation";
import { getNextReport, type ReportQueue } from "@/application/report-queue";
import { ErrorNotice } from "@/components/error-notice";
import { tabPanelProps, ViewTabs } from "@/components/ui/view-tabs";
import { TIME_ZONE } from "@/domain/competition";
import {
  createSupabaseLeagueModerationRepository,
  createSupabaseManagerLeagueModerationRepository,
  createSupabaseReportQueueRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { ReportsCard } from "../signalements/reports-card";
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
 * Back-office « Ligues » (#321, #383): two tabs in the URL (#1213). Pronos: every league, those
 * whose admin is inactive a chip away (#1326); above them, the queue of the reports (#1925).
 * Manager: every Manager league with where its mercato or season stands.
 */
export default async function AdminLeaguesPage({
  searchParams,
}: {
  searchParams: Promise<{ jeu?: string; supprimee?: string }>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const tab = search.jeu === "manager" ? "manager" : "predictions";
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
          <>
            {search.supprimee === "1" && (
              <p
                role="status"
                className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
              >
                {text.removedCount(1)}
              </p>
            )}
            <PredictionsPanel client={client} />
          </>
        )}
      </div>
    </AdminShell>
  );
}

type Client = Awaited<ReturnType<typeof adminOnly>>["client"];

async function PredictionsPanel({ client }: { client: Client }) {
  const [leagues, queue] = await Promise.all([
    attempt<AdminLeague[]>(() =>
      listAdminLeagues({
        moderation: createSupabaseLeagueModerationRepository(client),
      }).execute(),
    ),
    attempt<ReportQueue>(() =>
      getNextReport({ reports: createSupabaseReportQueueRepository(client) }).execute(),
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
          : text.summary(rows.length, rows.filter((l) => l.isPublic).length)}
      </p>
      {queue === "error" ? (
        <ErrorNotice retryHref="/admin/ligues" message={messages.errors.REPORTS_UNAVAILABLE} />
      ) : (
        <ReportsCard count={queue.left} />
      )}
      {leagues === "error" ? (
        <ErrorNotice retryHref="/admin/ligues" message={messages.errors.LEAGUES_UNAVAILABLE} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{text.idleHelp}</p>
          <LeaguesAdmin leagues={rows} />
        </>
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
