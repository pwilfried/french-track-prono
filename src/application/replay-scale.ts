import { missingPodiumRanks } from "@/domain/official-result";
import { placesChanged, rankPlayers, totalsOf } from "@/domain/ranking";
import { isScoringRule, scoringRulesOf } from "@/domain/scale";
import { competitionSeason } from "@/domain/season";

import {
  scoreEvent,
  type EventToScore,
  type PointsRepository,
  type ScoreLine,
} from "./compute-event-points";
import type { CompetitionAdminRepository } from "./create-competition";
import { UseCaseError } from "./errors";
import type { PlayerModerationRepository } from "./player-moderation";
import { checkRules, type ScoringRule } from "./scoring-rules";
import { getSeasonCutover, type SeasonRepository } from "./season";
import type { TrophyRepository } from "./trophies";

/** The top of the ranking the admin is told about. */
const TOP_PLACES = 10;
/** How many finals are read together: dozens of reads at once fail now and then (#691). */
const READ_BATCH = 4;

/** What a proposed scale would have changed in a competition: totals only, never a player. */
export type ScaleReplay = {
  competition: { slug: string; name: string };
  /** The predictions on its finals with a result. */
  predictions: number;
  /** Those that would have earned more or fewer points. */
  changed: number;
  /** Points won (+) or lost (−) per prediction, so per final played, on average; not rounded. */
  averageChange: number;
  /** The places of its top 10 that would have been held by someone else. */
  topPlacesChanged: number;
};

/**
 * « Rejoué sur la dernière compétition » (#2376): before the scale is saved, what it would have
 * changed in the last finished competition with results; null when there is none. Admin only, as
 * it reads every player's predictions.
 *
 * `rules` are the proposed values; a rule left out keeps the value the competition was scored with
 * (#1309). Both rankings are computed by `scoreEvent`, as the real points, and nothing is saved:
 * the ports it is given can only read.
 */
export function replayScale(ports: {
  competitions: Pick<CompetitionAdminRepository, "list">;
  points: Pick<PointsRepository, "competitionEvents" | "loadEvent">;
  players: Pick<PlayerModerationRepository, "list">;
  trophies: Pick<TrophyRepository, "seasonFacts">;
  seasons: Pick<SeasonRepository, "cutover">;
}) {
  /** The finals of a competition with a complete podium, as « Recalculer » reads them. */
  const finalsOf = async (slug: string): Promise<EventToScore[]> => {
    const ids = (await ports.points.competitionEvents(slug))
      .filter((e) => e.final && e.withResult)
      .map((e) => e.eventId);
    const finals: EventToScore[] = [];
    for (let i = 0; i < ids.length; i += READ_BATCH) {
      const read = await Promise.all(
        ids.slice(i, i + READ_BATCH).map((id) => ports.points.loadEvent(id)),
      );
      finals.push(...read.filter((e) => e !== null));
    }
    return finals.filter((e) => missingPodiumRanks(e.results).length === 0);
  };

  const lastFinished = async (today: string) => {
    const finished = (await ports.competitions.list())
      .filter((c) => !c.draft && c.endsOn < today)
      .sort((a, b) => b.endsOn.localeCompare(a.endsOn) || a.slug.localeCompare(b.slug));
    for (const competition of finished) {
      const finals = await finalsOf(competition.slug);
      if (finals.length > 0) return { competition, finals };
    }
    return null;
  };

  return {
    async execute(input: { rules: ScoringRule[]; today: string }): Promise<ScaleReplay | null> {
      const players = await ports.players.list();
      if (players === "not_admin") throw new UseCaseError("NOT_ADMIN");
      // The league jokers are not replayed: « nothing changed » would be wrong for their values.
      if (!input.rules.every((r) => isScoringRule(r.key))) {
        throw new UseCaseError("SCORING_RULE_UNKNOWN");
      }
      checkRules(input.rules);

      const last = await lastFinished(input.today);
      if (!last) return null;
      const { competition, finals } = last;

      const proposed = scoringRulesOf(input.rules);
      const before = finals.flatMap((event) => scoreEvent(event, null).lines);
      const after = finals.flatMap(
        (event) => scoreEvent({ ...event, rules: { ...event.rules, ...proposed } }, null).lines,
      );
      const changes = after.map((line, i) => line.points - before[i]!.points);

      // The ranking leaves out the blocked players and those excluded from its season (#1316).
      const season = competitionSeason(competition, await getSeasonCutover(ports).execute());
      const { exclusions = [] } = await ports.trophies.seasonFacts(season);
      const out = new Set([
        ...players.filter((p) => p.blocked).map((p) => p.id),
        ...exclusions.filter((x) => x.leagueId === null).map((x) => x.userId),
      ]);
      const ranking = (lines: ScoreLine[]) =>
        rankPlayers(
          totalsOf(
            lines.filter((l) => !out.has(l.userId)),
            () => "",
          ),
        );

      return {
        competition: { slug: competition.slug, name: competition.name },
        predictions: changes.length,
        changed: changes.filter((change) => change !== 0).length,
        averageChange:
          changes.length === 0 ? 0 : changes.reduce((sum, c) => sum + c, 0) / changes.length,
        topPlacesChanged: placesChanged(ranking(before), ranking(after), TOP_PLACES),
      };
    },
  };
}
