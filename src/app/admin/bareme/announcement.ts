import { ANNOUNCEMENT_SUBTITLE_MAX } from "@/domain/community";
import type { ScaleChange } from "@/domain/scale";

import { messages } from "../../messages.fr";

const text = messages.scale.announcement;

/** « lead : change, change, et 2 autres valeurs. », with as many changes as an announcement holds. */
function fit(leads: string[], changes: readonly ScaleChange[], end = ""): string {
  const parts = changes.map((c) => text.change(c.key, c.after));
  for (const lead of leads) {
    for (let shown = parts.length; shown > 0; shown--) {
      const left = parts.length - shown;
      const said = [...parts.slice(0, shown), ...(left > 0 ? [text.others(left)] : [])];
      const sentence = `${lead} : ${said.join(", ")}.${end}`;
      if (sentence.length <= ANNOUNCEMENT_SUBTITLE_MAX) return sentence;
    }
  }
  return `${leads.at(-1)}.${end}`;
}

/** The announcement of a change that starts with the next competition, ready to be read again. */
export const nextAnnouncement = (competition: string | null, changes: readonly ScaleChange[]) => ({
  title: text.nextTitle,
  subtitle: fit([text.from(competition), text.from(null)], changes),
});

/** The announcement of a correction of the competition under way. */
export const correctionAnnouncement = (competition: string, changes: readonly ScaleChange[]) => ({
  title: text.correctTitle,
  subtitle: fit([competition, text.underway], changes, ` ${text.recomputed}`),
});
