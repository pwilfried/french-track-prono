import { UseCaseError, type ErrorCode } from "@/application/errors";
import { listManagerScoreRuns } from "@/application/manager-score-runs";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { createSupabaseManagerScoreRunRepository } from "@/infra";
import { cn } from "@/lib/utils";

import { messages } from "../../../messages.fr";
import { computeManagerScoresAction } from "../../competitions/actions";
import { ActionNotice, AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { ManagerTabs } from "../manager-tabs";

/**
 * Manager › Points (#1307): every results sheet computes the Manager scores of its competition;
 * here, the last computation of each one, and « Recalculer » when a result came after it.
 */
export default async function ManagerPointsPage({
  searchParams,
}: {
  searchParams: Promise<{ manager?: string; erreur?: string }>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const error =
    search.erreur && search.erreur in messages.errors
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  let runs;
  try {
    runs = await listManagerScoreRuns({
      runs: createSupabaseManagerScoreRunRepository(client),
    }).execute();
  } catch (e) {
    if (!(e instanceof UseCaseError)) throw e;
    runs = null;
  }
  const t = messages.adminManagerPoints;

  return (
    <AdminShell title={messages.managerRules.title} section="manager">
      <ManagerTabs current="points" />
      <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      <ActionNotice saved={false} error={error} />
      {search.manager !== undefined && !error && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {t.computed(Number(search.manager) || 0)}
        </p>
      )}
      {runs === null ? (
        <ErrorNotice
          retryHref="/admin/manager/points"
          message={messages.errors.MANAGER_SCORES_UNAVAILABLE}
        />
      ) : runs.length === 0 ? (
        <p className="rounded-card border border-border bg-card p-3.5 text-sm text-muted-foreground">
          {t.empty}
        </p>
      ) : (
        <ul aria-label={t.title} className="flex flex-col gap-2">
          {runs.map((run) => (
            <li
              key={run.competitionSlug}
              className={cn(
                "flex flex-col gap-2 rounded-card border p-3.5",
                run.upToDate
                  ? "border-border bg-card"
                  : "border-transparent bg-gold-soft text-gold-ink",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="min-w-0 font-bold break-words">{run.competitionName}</h2>
                {run.upToDate && (
                  <span className="shrink-0 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-bold text-success-text">
                    {t.upToDate}
                  </span>
                )}
              </div>
              <p className={cn("text-sm", run.upToDate && "text-muted-foreground")}>
                {t.lastRun(run.computedAt, run.teams)}
              </p>
              {!run.upToDate && (
                <>
                  <p className="text-sm font-semibold">{t.resultsAfter(run.resultsAfter)}</p>
                  <form action={computeManagerScoresAction}>
                    <input type="hidden" name="competition" value={run.competitionSlug} />
                    <input type="hidden" name="from" value="points" />
                    <SubmitButton
                      pendingLabel={t.recomputing}
                      ariaLabel={t.recomputeLabel(run.competitionName)}
                    >
                      {t.recompute}
                    </SubmitButton>
                  </form>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
