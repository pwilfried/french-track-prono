import Link from "next/link";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { UndoOutcome } from "@/application/list-admin-actions";
import { listScoringRules, type ScoringRule } from "@/application/scoring-rules";
import { SubmitButton } from "@/components/account/submit-button";
import { ErrorNotice } from "@/components/error-notice";
import { createSupabaseScoringRuleRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { undoScaleAction } from "./actions";
import { ScaleDraftEditor } from "./scale-draft-editor";
import { loadScaleTargets } from "./targets";

const text = messages.scale;

type Search = {
  /** After a save: the line of the history that undoes it. */
  enregistre?: string;
  /** After a correction: the competition, and « non » when its points were not computed. */
  corrige?: string;
  recalcul?: string;
  annule?: string;
  erreur?: string;
};

/** The scale (#262, #1310): every value the points are computed with, tried out then reviewed. */
export default async function ScalePage({ searchParams }: { searchParams: Promise<Search> }) {
  const { client } = await adminOnly();
  const search = await searchParams;
  let rules: ScoringRule[] | "error";
  try {
    rules = await listScoringRules({
      rules: createSupabaseScoringRuleRepository(client),
    }).execute();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    rules = "error";
  }

  return (
    <AdminShell title={text.title} section="scale">
      <p className="text-sm text-muted-foreground">{text.subtitle}</p>
      <Outcome
        search={search}
        targets={search.enregistre || search.corrige ? await loadScaleTargets(client) : null}
      />
      {rules === "error" ? (
        <ErrorNotice
          retryHref="/admin/bareme"
          message={messages.errors.SCORING_RULES_UNAVAILABLE}
        />
      ) : (
        <ScaleDraftEditor current={rules} />
      )}
    </AdminShell>
  );
}

const CARD = "flex flex-col gap-1 rounded-card border border-border bg-card p-4";

/** What the last save, correction or undo did. */
function Outcome({
  search,
  targets,
}: {
  search: Search;
  targets: Awaited<ReturnType<typeof loadScaleTargets>>;
}) {
  if (search.enregistre) {
    const next = targets?.next;
    return (
      <section className={CARD}>
        <p role="status" className="font-bold">
          {next ? text.savedFor(next.name, text.day(next.startsOn)) : text.saved}
        </p>
        <p className="text-sm text-muted-foreground">{text.logged}</p>
        <form action={undoScaleAction} className="mt-2">
          <input type="hidden" name="id" value={search.enregistre} />
          <SubmitButton variant="outline" pendingLabel={text.undoing} className="min-h-11">
            {text.undo}
          </SubmitButton>
        </form>
      </section>
    );
  }
  const corrected = targets?.underway.find((c) => c.slug === search.corrige);
  if (corrected) {
    const failed = search.recalcul === "non";
    return (
      <section className={CARD}>
        <p role={failed ? "alert" : "status"} className="font-bold">
          {failed ? text.correctedOnly(corrected.name) : text.corrected(corrected.name)}
        </p>
        <p className="text-sm text-muted-foreground">{text.logged}</p>
        {failed && (
          <Link
            href={`/admin/competitions/${corrected.slug}?onglet=reglages`}
            className="inline-flex min-h-11 items-center font-bold underline"
          >
            {text.openSettings}
          </Link>
        )}
      </section>
    );
  }
  if (search.annule === "undone") {
    return (
      <p role="status" className={`${CARD} font-bold`}>
        {text.undone}
      </p>
    );
  }
  const refused =
    messages.adminLog.undoOutcome[search.annule as Exclude<UndoOutcome, "undone">] ??
    messages.errors[search.erreur as ErrorCode];
  return refused ? (
    <p role="alert" className={`${CARD} font-semibold text-accent-text`}>
      {refused}
    </p>
  ) : null;
}
