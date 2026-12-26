import { messages } from "@/app/messages.fr";
import type { Trophy } from "@/domain/trophies";

const text = messages.trophies;
const words = text.celebration;

/** What the trophy was won for: « 1er de Ma Ligue », « Meilleure soirée de… ». */
export function trophyReason(trophy: Pick<Trophy, "kind" | "metal" | "leagueName">): string {
  const league = trophy.leagueName ?? "";
  const place = trophy.metal ? (words.place[trophy.metal] ?? "") : "";
  switch (trophy.kind) {
    case "league":
      return words.reason.league(place, league);
    case "manager":
      return words.reason.manager(place, league);
    case "pentathlon":
      return words.reason.pentathlon(place, league);
    case "national_team":
      return words.reason.national_team(place, league);
    case "general":
      return words.reason.general(trophy.metal ? text.laurelPlace[trophy.metal] : "");
    case "chrono":
      return words.reason.chrono(league);
    case "record":
      return words.reason.record(league);
    case "witness":
      return words.reason.witness;
  }
}
