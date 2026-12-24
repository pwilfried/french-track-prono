import { UseCaseError } from "@/application/errors";
import { getPodiumFlags, type PodiumFlag } from "@/application/ranking-exclusions";
import { ErrorNotice } from "@/components/error-notice";
import { competitionSeason, seasonBounds, seasonName, seasonOf } from "@/domain/season";
import { createSupabaseRankingExclusionRepository, createSupabaseTrophyRepository } from "@/infra";

import { currentCompetitionDay, loadCompetitions, loadSeasonCutover } from "../../competition";
import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { PodiumFlags } from "./podium-flags";
import { AwardForm, CutoverForm, WitnessForm } from "./trophy-forms";

const text = messages.adminTrophies;

/**
 * The season trophies (#822): the cutover of the athletics season (#1225), drawing the trophies
 * and the FrenchTrack account of the Témoin d'or. On top, the podiums to check (#1316).
 */
export default async function AdminTrophiesPage() {
  const { client } = await adminOnly();
  let witness: string | null | "error";
  try {
    witness = await createSupabaseTrophyRepository(client).witness();
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    witness = "error";
  }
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

  return (
    <AdminShell title={text.title} section="trophies">
      <p className="text-sm text-muted-foreground">{text.subtitle}</p>
      {flags === "error" ? (
        <ErrorNotice retryHref="/admin/trophees" message={messages.adminExclusion.flagsError} />
      ) : (
        <PodiumFlags flags={flags} />
      )}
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
      <section
        aria-labelledby="witness-title"
        className="flex flex-col gap-2 rounded-card border border-border bg-card p-3"
      >
        <h2 id="witness-title" className="text-sm font-boldr text-muted-foreground">
          {text.witnessTitle}
        </h2>
        <p className="text-sm">{text.witnessHelp}</p>
        {witness === "error" ? (
          <ErrorNotice retryHref="/admin/trophees" message={messages.errors.TROPHIES_UNAVAILABLE} />
        ) : (
          <WitnessForm pseudo={witness} />
        )}
      </section>
    </AdminShell>
  );
}
