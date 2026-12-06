import { competitionSeason, seasonOf, type SeasonCutover } from "@/domain/season";

import type { PointsRepository } from "./compute-event-points";
import type { CompetitionAdminRepository } from "./create-competition";

/** A competition whose points a change of the scale leaves behind (#1215). */
export type ScaleImpact = {
  slug: string;
  name: string;
  /** Its finals with prediction points, computed with the scale of the time. */
  scored: number;
  /** Under way today: its next finals take the new scale, the earlier ones keep the old. */
  running: boolean;
};

/**
 * What the admin is warned of before changing the scale (#1215): the competitions of the season
 * (the athletics season of `today`, #1225) already started, with finals already scored or running today, in
 * running order. A change never recomputes them: the admin does it competition by competition.
 */
export function scaleChangeImpact(ports: {
  competitions: Pick<CompetitionAdminRepository, "list">;
  points: Pick<PointsRepository, "progress">;
}) {
  return {
    async execute(input: { today: string; cutover: SeasonCutover }): Promise<ScaleImpact[]> {
      const season = seasonOf(input.today, input.cutover);
      const started = (await ports.competitions.list())
        .filter((c) => c.startsOn <= input.today && competitionSeason(c, input.cutover) === season)
        .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
      const lines = await Promise.all(
        started.map(async (c) => ({
          slug: c.slug,
          name: c.name,
          scored: (await ports.points.progress(c.slug)).scored.length,
          running: c.endsOn >= input.today,
        })),
      );
      return lines.filter((l) => l.scored > 0 || l.running);
    },
  };
}
