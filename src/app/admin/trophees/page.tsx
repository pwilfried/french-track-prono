import { UseCaseError } from "@/application/errors";
import { getPodiumFlags, type PodiumFlag } from "@/application/ranking-exclusions";
import { ErrorNotice } from "@/components/error-notice";
import { competitionSeason, seasonBounds, seasonName, seasonOf } from "@/domain/season";
import { MedalDot } from "@/components/game/medal-dot";
import {
  createSupabaseJobRunReader,
  createSupabaseRankingExclusionRepository,
  createSupabaseRewardsAdminReader,
} from "@/infra";

import { currentCompetitionDay, loadCompetitions, loadSeasonCutover } from "../../competition";
import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { PodiumFlags } from "./podium-flags";
import { AwardForm, CutoverForm } from "./trophy-forms";

const text = messages.adminTrophies;

const KINDS = ["general", "league", "manager", "chrono", "record", "witness"] as const;
const MEDAL = { gold: 1, silver: 2, bronze: 3 } as const;

/**
 * The season trophies (#822, #1315): the last automatic draw, the roll of the season, the
 * catalogue, the cutover of the athletics season (#1225) and the draw by hand. On top, the
 * podiums to check (#1316).
 */
export default async function AdminTrophiesPage() {
  const { client } = await adminOnly();
  const rewards = createSupabaseRewardsAdminReader(client);
  const [{ coming, past }, cutover] = await Promise.all([loadCompetitions(), loadSeasonCutover()]);
  const current = seasonOf(currentCompetitionDay(), cutover);
  // « Podium à vérifier » (#1316): the suspect groups of the season, computed in the database.
  let flags: PodiumFlag[] | "error";
  try {
    flags = await getPodiumFlags({
      exclusions: createSupabaseRankingExclusionRepository(client),
    }).execute({ season: current });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    flags = "error";
  }
  const seasons = [
    ...new Set([current, ...[...coming, ...past].map((c) => competitionSeason(c, cutover))]),
  ]
    .sort((a, b) => b - a)
    .map((season) => ({ season, name: seasonName(season) }));

  let run:
    Awaited<ReturnType<ReturnType<typeof createSupabaseJobRunReader>["latest"]>>[number] | null;
  let roll: Awaited<ReturnType<typeof rewards.roll>> | "error";
  let counts: Record<string, number> = {};
  try {
    run =
      (await createSupabaseJobRunReader(client).latest()).find((r) => r.job === "trophies") ?? null;
    [roll, counts] = await Promise.all([rewards.roll(current), rewards.counts(current)]);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    run = null;
    roll = "error";
  }
  const when = (iso: string) =>
    new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Paris",
    }).format(new Date(iso));

  return (
    <AdminShell
      title={messages.adminCompetitions.section.trophies}
      section="trophies"
      back={{ href: "/admin/recompenses", label: text.backToRewards }}
    >
      <p className="text-sm text-muted-foreground">{text.subtitle}</p>
      {flags === "error" ? (
        <ErrorNotice retryHref="/admin/trophees" message={messages.adminExclusion.flagsError} />
      ) : (
        <PodiumFlags flags={flags} />
      )}
      <section
        aria-labelledby="run-title"
        className="flex flex-col gap-1 rounded-card border border-border bg-card p-3"
      >
        <h2 id="run-title" className="text-sm font-boldr text-muted-foreground">
          {text.runTitle}
        </h2>
        <p
          className={
            run?.result === "failed" ? "text-sm font-semibold text-accent-text" : "text-sm"
          }
        >
          {run === null
            ? text.runNever
            : run.result === "failed"
              ? text.runFailed(when(run.startedAt), run.failed)
              : text.runOk(when(run.startedAt), run.done)}
        </p>
      </section>
      <section
        aria-labelledby="roll-title"
        className="flex flex-col gap-2 rounded-card border border-border bg-card p-3"
      >
        <h2 id="roll-title" className="text-sm font-boldr text-muted-foreground">
          {text.rollTitle(seasonName(current))}
        </h2>
        {roll === "error" ? (
          <ErrorNotice retryHref="/admin/trophees" message={messages.errors.TROPHIES_UNAVAILABLE} />
        ) : roll.length === 0 ? (
          <p className="text-sm">{text.rollEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {roll.map((line) => (
              <li key={line.id} className="flex min-h-11 items-center gap-2 text-sm">
                {line.metal ? (
                  <MedalDot rank={MEDAL[line.metal]} size="sm" />
                ) : (
                  <span className="size-6 shrink-0" aria-hidden="true" />
                )}
                <span className="font-semibold [overflow-wrap:anywhere]">{line.pseudo}</span>
                <span className="text-muted-foreground [overflow-wrap:anywhere]">
                  {text.kinds[line.kind].name}
                  {line.leagueName ? `, ${line.leagueName}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        aria-labelledby="catalog-title"
        className="flex flex-col gap-2 rounded-card border border-border bg-card p-3"
      >
        <h2 id="catalog-title" className="text-sm font-boldr text-muted-foreground">
          {text.catalogTitle}
        </h2>
        <ul className="flex flex-col gap-2">
          {KINDS.map((kind) => (
            <li key={kind} className="flex flex-col text-sm">
              <span className="font-semibold">{text.kinds[kind].name}</span>
              <span>{text.kinds[kind].rule}</span>
              <span className="text-muted-foreground">{text.given(counts[kind] ?? 0)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section
        aria-labelledby="cutover-title"
        className="flex flex-col gap-2 rounded-card border border-border bg-card p-3"
      >
        <h2 id="cutover-title" className="text-sm font-boldr text-muted-foreground">
          {text.cutoverTitle}
        </h2>
        <p className="text-sm">{text.cutoverHelp}</p>
        <p className="text-sm font-semibold">
          {text.currentSeason(seasonName(current), seasonBounds(current, cutover).startsOn)}
        </p>
        <CutoverForm cutover={cutover} />
      </section>
      <section
        aria-labelledby="award"
        className="flex flex-col gap-2 rounded-card border border-border bg-card p-3"
      >
        <h2 id="award" className="text-sm font-boldr text-muted-foreground">
          {text.awardTitle}
        </h2>
        <p className="text-sm">{text.awardHelp}</p>
        <AwardForm seasons={seasons} current={current} />
      </section>
    </AdminShell>
  );
}
