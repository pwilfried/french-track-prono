import { messages } from "@/app/messages.fr";
import { managerFamilies, type ManagerRules } from "@/domain/manager-rules";

/** The families of a league in a sentence, as written on the stadium (#2099). */
export const familyList = (lineup: ManagerRules["lineup"]) =>
  messages.lineup.familyList(managerFamilies(lineup).map((f) => messages.lineup.zone[f]));
