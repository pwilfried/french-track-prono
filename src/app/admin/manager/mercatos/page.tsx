import Link from "next/link";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { listAdminMercatos, type AdminMercato } from "@/application/manager-mercatos-admin";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import {
  createSupabaseManagerLeagueModerationRepository,
  createSupabaseManagerMercatoAdminRepository,
} from "@/infra";
import { cn } from "@/lib/utils";

import { messages } from "../../../messages.fr";
import { ActionNotice, AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { ManagerTabs } from "../manager-tabs";
import { rerunRoundAction } from "./actions";

const t = messages.adminMercatos;
const SEASON_SHOWN = 3;

function MercatoCard({ mercato }: { mercato: AdminMercato }) {
  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-card border p-3.5",
        mercato.stuck ? "border-transparent bg-gold-soft text-gold-ink" : "border-border bg-card",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 font-bold break-words">{mercato.name}</h3>
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-foreground">
          {mercato.stuck ? t.stuck : t.running}
        </span>
      </div>
      <p className="text-sm">{t.round(mercato.round, mercato.roundEndsAt)}</p>
      <p className="text-sm">{t.bidders(mercato.bidders, mercato.memberCount)}</p>
      {mercato.stuck && (
        <form action={rerunRoundAction}>
          <input type="hidden" name="league" value={mercato.id} />
          <SubmitButton pendingLabel={t.rerunning} ariaLabel={t.rerunLabel(mercato.name)}>
            {t.rerun}
          </SubmitButton>
        </form>
      )}
    </li>
  );
}

/**
 * Manager › Mercatos (#1314): the rounds stuck first, the mercatos under way, then the leagues in
 * season. Never an amount nor a number of bids per player (#1606): the server does not send them.
 */
export default async function ManagerMercatosPage({
  searchParams,
}: {
  searchParams: Promise<{ relance?: string; erreur?: string; code?: string; voir?: string }>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const error =
    search.erreur && search.erreur in messages.errors
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  let loaded;
  try {
    loaded = await listAdminMercatos({
      leagues: createSupabaseManagerLeagueModerationRepository(client),
      mercatos: createSupabaseManagerMercatoAdminRepository(client),
    }).execute({ now: new Date() });
  } catch (e) {
    if (!(e instanceof UseCaseError)) throw e;
    loaded = null;
  }
  const code = search.erreur === "MERCATO_RERUN_FAILED" ? (search.code ?? "").slice(0, 12) : "";
  const seasonAll = search.voir === "tout";

  return (
    <AdminShell title={messages.managerRules.title} section="manager">
      <ManagerTabs current="mercatos" />
      <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      <ActionNotice
        saved={false}
        error={error ? (code ? `${error} ${t.codeToPassOn(code)}` : error) : null}
      />
      {search.relance !== undefined && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {t.rerunDone(Number(search.relance) || 0)}
        </p>
      )}
      {loaded === null ? (
        <ErrorNotice
          retryHref="/admin/manager/mercatos"
          message={messages.errors.LEAGUES_UNAVAILABLE}
        />
      ) : (
        <>
          {loaded.stuck.length > 0 && (
            <section aria-labelledby="mercatos-stuck" className="flex flex-col gap-2">
              <h2 id="mercatos-stuck" className="font-display text-xl font-bold uppercase">
                {t.stuckTitle}
              </h2>
              <ul aria-label={t.stuckTitle} className="flex flex-col gap-2">
                {loaded.stuck.map((m) => (
                  <MercatoCard key={m.id} mercato={m} />
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="mercatos-running" className="flex flex-col gap-2">
            <h2 id="mercatos-running" className="font-display text-xl font-bold uppercase">
              {t.runningTitle}
            </h2>
            {loaded.running.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.noneRunning}</p>
            ) : (
              <ul aria-label={t.runningTitle} className="flex flex-col gap-2">
                {loaded.running.map((m) => (
                  <MercatoCard key={m.id} mercato={m} />
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="mercatos-season" className="flex flex-col gap-2">
            <h2 id="mercatos-season" className="font-display text-xl font-bold uppercase">
              {t.seasonTitle}
            </h2>
            {loaded.season.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.noneSeason}</p>
            ) : (
              <ul aria-label={t.seasonTitle} className="flex flex-col gap-2">
                {(seasonAll ? loaded.season : loaded.season.slice(0, SEASON_SHOWN)).map((l) => (
                  <li
                    key={l.id}
                    className="flex flex-col rounded-card border border-border bg-card p-3.5"
                  >
                    <span className="font-bold break-words">{l.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {t.members(l.memberCount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!seasonAll && loaded.season.length > SEASON_SHOWN && (
              <Link
                href="/admin/manager/mercatos?voir=tout"
                className="flex min-h-11 items-center justify-center rounded-full border border-border font-semibold"
              >
                {t.seeMore(loaded.season.length - SEASON_SHOWN)}
              </Link>
            )}
          </section>
        </>
      )}
    </AdminShell>
  );
}
