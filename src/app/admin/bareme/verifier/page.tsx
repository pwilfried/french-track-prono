import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { UseCaseError } from "@/application/errors";
import { replayScale, type ScaleReplay } from "@/application/replay-scale";
import type { ScaleTarget } from "@/application/scale-calendar";
import { listScoringRules, type ScoringRule } from "@/application/scoring-rules";
import { ScaleReview, type ScaleWhen } from "@/components/admin/scale-review";
import { ErrorNotice } from "@/components/error-notice";
import { ChevronRight } from "@/components/game/icons";
import { SECTION_TITLE } from "@/components/game/section-title";
import { scaleChanges, type ScaleChange } from "@/domain/scale";
import {
  createSupabaseCompetitionAdminRepository,
  createSupabasePlayerModerationRepository,
  createSupabasePointsRepository,
  createSupabaseScoringRuleRepository,
  createSupabaseSeasonRepository,
  createSupabaseTrophyRepository,
} from "@/infra";

import { currentDay } from "../../../competition";
import { messages } from "../../../messages.fr";
import { AdminShell } from "../../competitions/admin-shell";
import { adminOnly } from "../../guard";
import { saveScaleAction } from "../actions";
import { correctionAnnouncement, nextAnnouncement } from "../announcement";
import { draftQuery, draftValues } from "../draft";
import { loadScaleTargets } from "../targets";

const text = messages.scale;

/** « N changements » (#1310): before and after, the replay, when it starts, one save. */
export default async function ScaleReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { client } = await adminOnly();
  const search = await searchParams;
  const proposed = draftValues({
    get: (key) => (typeof search[key] === "string" ? search[key] : null),
  });
  let current: ScoringRule[];
  try {
    current = await listScoringRules({
      rules: createSupabaseScoringRuleRepository(client),
    }).execute();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return (
      <AdminShell
        title={text.title}
        section="scale"
        back={{ href: "/admin/bareme", label: text.title }}
      >
        <ErrorNotice
          retryHref="/admin/bareme"
          message={messages.errors.SCORING_RULES_UNAVAILABLE}
        />
      </AdminShell>
    );
  }
  const changes = scaleChanges(current, proposed);
  if (changes.length === 0) redirect("/admin/bareme");
  const targets = await loadScaleTargets(client);

  return (
    <AdminShell
      title={text.changes(changes.length)}
      section="scale"
      back={{ href: `/admin/bareme?${draftQuery(changes)}`, label: text.title }}
    >
      <ul
        aria-label={text.changesLabel}
        className="divide-y divide-border rounded-card border border-border bg-card"
      >
        {changes.map((c) => (
          <li key={c.key} className="flex min-h-14 items-center gap-2.5 px-3 py-2">
            <span className="min-w-0 flex-1 font-semibold">{text.rules[c.key]}</span>
            <span className="font-game text-xl text-muted-foreground tabular-nums">
              {text.shown(c.key, c.before)}
            </span>
            <span className="sr-only">{text.becomes}</span>
            <ChevronRight aria-hidden className="size-4 shrink-0" />
            <span className="font-game text-2xl font-bold text-game-gold-text tabular-nums">
              {text.shown(c.key, c.after)}
            </span>
          </li>
        ))}
      </ul>
      <Suspense
        fallback={
          <ReplayFrame>
            <p role="status" className="rounded-card border border-border bg-card p-4 text-sm">
              {text.replay.loading}
            </p>
          </ReplayFrame>
        }
      >
        <Replay client={client} changes={changes} />
      </Suspense>
      <ScaleReview
        changes={changes}
        whens={whensOf(changes, targets?.next ?? null, targets?.underway ?? [])}
        action={saveScaleAction}
      />
    </AdminShell>
  );
}

/** The next competition, proposed first, then each one under way that can be corrected. */
function whensOf(
  changes: ScaleChange[],
  next: ScaleTarget | null,
  underway: ScaleTarget[],
): ScaleWhen[] {
  return [
    {
      value: "next",
      title: text.when.next,
      hint: next ? text.when.nextHint(next.name, text.day(next.startsOn)) : text.when.noNextHint,
      save: next ? text.saveFor(text.day(next.startsOn, false)) : text.save,
      announcement: nextAnnouncement(next?.name ?? null, changes),
    },
    ...underway.map((c) => ({
      value: c.slug,
      title: text.when.correct,
      hint: text.when.correctHint(c.name),
      save: text.correct,
      announcement: correctionAnnouncement(c.name, changes),
    })),
  ];
}

function ReplayFrame({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby="replay" className="flex flex-col gap-2">
      <h2 id="replay" className={SECTION_TITLE}>
        {title ?? text.replay.title}
      </h2>
      {children}
    </section>
  );
}

/** What the changes would have done to the last finished competition (#2376); saves nothing. */
async function Replay({ client, changes }: { client: SupabaseClient; changes: ScaleChange[] }) {
  let replay: ScaleReplay | null;
  try {
    replay = await replayScale({
      competitions: createSupabaseCompetitionAdminRepository(client),
      points: createSupabasePointsRepository(client),
      players: createSupabasePlayerModerationRepository(client),
      trophies: createSupabaseTrophyRepository(client),
      seasons: createSupabaseSeasonRepository(client),
    }).execute({
      rules: changes.map((c) => ({ key: c.key, value: c.after })),
      today: currentDay(),
    });
  } catch (error) {
    // The replay is a help: without it, the changes can still be saved.
    if (!(error instanceof UseCaseError)) throw error;
    return (
      <ReplayFrame>
        <p className="text-sm">{text.replay.failed}</p>
      </ReplayFrame>
    );
  }
  if (!replay) {
    return (
      <ReplayFrame>
        <p className="text-sm">{text.replay.none}</p>
      </ReplayFrame>
    );
  }
  const t = text.replay;
  const figures = [
    { value: t.count(replay.changed), label: t.changed(replay.changed, replay.predictions) },
    { value: t.average(replay.averageChange), label: t.averageUnit, gold: true },
    { value: t.count(replay.topPlacesChanged), label: t.top(replay.topPlacesChanged) },
  ];
  return (
    <ReplayFrame title={t.titleOf(replay.competition.name)}>
      <ul className="grid grid-cols-3 gap-2">
        {figures.map((f) => (
          <li key={f.label} className="rounded-card border border-border bg-card px-2.5 py-3">
            <span
              className={`block font-game text-2xl font-bold tabular-nums ${f.gold ? "text-game-gold-text" : ""}`}
            >
              {f.value}
            </span>
            <span className="block text-xs text-muted-foreground">{f.label}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{t.note}</p>
    </ReplayFrame>
  );
}
