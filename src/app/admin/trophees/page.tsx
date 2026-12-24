import Link from "next/link";

import { UseCaseError } from "@/application/errors";
import { getPodiumFlags, type PodiumFlag } from "@/application/ranking-exclusions";
import { ErrorNotice } from "@/components/error-notice";
import { competitionSeason, seasonBounds, seasonName, seasonOf } from "@/domain/season";
import { MedalDot } from "@/components/game/medal-dot";
import { TROPHY_ART } from "@/components/profile/trophy-showcase";
import { buttonVariants } from "@/components/ui/button";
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELD = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base";
/** The rankings the exclusion screen (#1316) handles: the general one and the league podiums. */
const EXCLUDABLE = new Set(["general", "league"]);

/**
 * The season trophies (#822, #1315): the last automatic draw, the roll of a season (filtered by
 * season and league, with « Exclure » on the current one), the catalogue, the cutover of the
 * athletics season (#1225) and the draw by hand. On top, the podiums to check (#1316).
 */
export default async function AdminTrophiesPage({
  searchParams,
}: {
  searchParams: Promise<{ saison?: string; ligue?: string }>;
}) {
  const search = await searchParams;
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
  const shown = seasons.find((s) => String(s.season) === search.saison)?.season ?? current;

  let run:
    Awaited<ReturnType<ReturnType<typeof createSupabaseJobRunReader>["latest"]>>[number] | null;
  let roll: Awaited<ReturnType<typeof rewards.roll>> | "error";
  let leagues: { id: string; name: string }[] = [];
  let counts: Record<string, number> = {};
  let league: string | null = null;
  try {
    run =
      (await createSupabaseJobRunReader(client).latest()).find((r) => r.job === "trophies") ?? null;
    [leagues, counts] = await Promise.all([rewards.leagues(shown), rewards.counts(current)]);
    league =
      search.ligue && UUID.test(search.ligue) && leagues.some((l) => l.id === search.ligue)
        ? search.ligue
        : null;
    roll = await rewards.roll(shown, league);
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
      title={text.title}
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
          {text.rollTitle(seasonName(shown))}
        </h2>
        <form method="get" aria-label={text.rollFilter} className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
              {text.seasonLabel}
              <select name="saison" defaultValue={String(shown)} className={FIELD}>
                {seasons.map((s) => (
                  <option key={s.season} value={s.season}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
              {text.leagueLabel}
              <select name="ligue" defaultValue={league ?? ""} className={FIELD}>
                <option value="">{text.allLeagues}</option>
                {leagues.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="submit" className={buttonVariants({ variant: "muted" })}>
            {text.filter}
          </button>
        </form>
        {roll === "error" ? (
          <ErrorNotice retryHref="/admin/trophees" message={messages.errors.TROPHIES_UNAVAILABLE} />
        ) : roll.length === 0 ? (
          <p className="text-sm">{league ? text.rollEmptyLeague : text.rollEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {roll.map((line) => (
              <li key={line.id} className="flex min-h-11 items-center gap-2 text-sm">
                {line.metal ? (
                  <MedalDot rank={MEDAL[line.metal]} size="sm" />
                ) : (
                  <span className="size-6 shrink-0" aria-hidden="true" />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold [overflow-wrap:anywhere]">{line.pseudo}</span>
                  <span className="text-muted-foreground [overflow-wrap:anywhere]">
                    {text.kinds[line.kind].name}
                    {line.leagueName ? `, ${line.leagueName}` : ""}
                  </span>
                </span>
                {shown === current && EXCLUDABLE.has(line.kind) && (
                  <Link
                    href={`/admin/trophees/exclure?joueur=${line.userId}&ligue=${line.leagueId ?? "general"}`}
                    aria-label={text.excludeOf(line.pseudo)}
                    className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-accent-text underline"
                  >
                    {text.exclude}
                  </Link>
                )}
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
          {KINDS.map((kind) => {
            const Art = TROPHY_ART[kind];
            return (
              <li key={kind} data-kind={kind} className="flex items-start gap-3 text-sm">
                <Art className="size-10 shrink-0 text-game-medal-gold-ink" strokeWidth={1.5} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">{text.kinds[kind].name}</span>
                  <span>{text.kinds[kind].rule}</span>
                  <span className="text-muted-foreground">{text.given(counts[kind] ?? 0)}</span>
                </span>
              </li>
            );
          })}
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
