import type { CompetitionAdminRepository } from "./create-competition";

/** A competition a change of the scale leaves alone (#1309). */
export type ScaleImpact = { slug: string; name: string };

/**
 * What the admin is told before changing the scale (#1215): the competitions running today, in
 * running order. Past its first lock, a competition keeps its scale to the end (#1309).
 */
export function scaleChangeImpact(ports: {
  competitions: Pick<CompetitionAdminRepository, "list">;
}) {
  return {
    async execute(input: { today: string }): Promise<ScaleImpact[]> {
      return (await ports.competitions.list())
        .filter((c) => c.startsOn <= input.today && c.endsOn >= input.today)
        .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
        .map((c) => ({ slug: c.slug, name: c.name }));
    },
  };
}
