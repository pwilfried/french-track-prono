import { messages } from "@/app/messages.fr";
import type { FamilyBuild } from "@/domain/manager-build";

const text = messages.catalogue.gap;

/**
 * The words of a family of the team under construction, the same on the family chips, « Mon
 * équipe en construction » and « Mes enchères par famille » (#1168), all from `teamBuild()`.
 */
export function familyWords(f: FamilyBuild) {
  const name = messages.catalogue.families[f.family];
  const lacking = f.sexes.filter((s) => s.missing > 0);
  const gap =
    f.missing > 0
      ? text.missing(f.missing, lacking)
      : f.fullSexes.length > 0
        ? f.fullSexes.map((s) => text.tooMany[s]).join(", ")
        : null;
  return {
    name,
    /** « 2/3 »: the athletes of the family against its minimum. */
    total: `${f.have}/${f.need}`,
    /** « F 1/1 », « H 0/1 », each with whether its minimum is reached. */
    sexes: f.sexes.map((s) => ({
      sex: s.sex,
      label: text.sex(s.sex, s.have, s.min),
      done: s.missing === 0,
    })),
    /** What the family lacks, short; null once complete. */
    gap,
    chip: text.chip(name, gap, f.done),
    /** For a screen reader: the whole line in words. */
    spoken: [
      text.line(name, f.have, f.need),
      ...f.sexes.map((s) => text.sexLabel(s.sex, s.have, s.min)),
      gap ?? text.done,
    ].join(", "),
  };
}
