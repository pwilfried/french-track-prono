import { messages } from "@/app/messages.fr";
import type { TeamQuota } from "@/domain/manager-rules";

const text = messages.catalogue.quota;

/** What one quota asks for: both sexes when `minPerSex` is set, else a number of athletes. */
function what({ min, minPerSex }: Pick<TeamQuota, "min" | "minPerSex">): string {
  if (minPerSex > 0 && min <= minPerSex * 2) {
    return `${text.women(minPerSex)} et ${text.men(minPerSex)}`;
  }
  if (min <= 0) return "";
  // A larger `min` than the sexes need: the sexes are a part of it.
  return minPerSex > 0
    ? `${text.athletes(min)}, dont ${text.women(minPerSex)} et ${text.men(minPerSex)}`
    : text.athletes(min);
}

/**
 * The quotas of a league in one sentence (#2219): the same everywhere, or family by family when
 * they differ. Empty when no family asks for anyone.
 */
export function quotaSentence(quotas: Pick<TeamQuota, "family" | "min" | "minPerSex">[]): string {
  const asks = quotas.map((q) => ({ family: q.family, what: what(q) }));
  if (asks.every((a) => a.what === "")) return "";
  if (asks.every((a) => a.what === asks[0]!.what)) return text.same(asks[0]!.what);
  return text.differ(
    asks
      .filter((a) => a.what !== "")
      .map((a) => text.family(messages.lineup.zone[a.family].toLowerCase(), a.what)),
  );
}
