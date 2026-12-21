import { nameKey } from "./wikidata-match";

/** The most athletes one "link the safe links" action may touch (#2009). */
export const MAX_SAFE_LINKS = 200;

/** An athlete to link by hand, with the items saved for them. */
export type LinkToReview = {
  athleteId: string;
  name: string;
  countryCode: string;
  candidates: { wikidataId: string; label: string; countryCode: string | null }[];
};

/** An item to link to an athlete without asking. */
export type SafeLink = { athleteId: string; wikidataId: string };

/**
 * The links that need no choice (#2009): one candidate only, whose name is ours (accents, case
 * and punctuation aside) and whose country is ours. The discipline agrees too: the script saves
 * only candidates that are athletes (sport: athletics), which is why a candidate stores none.
 * An item wanted by two athletes is left to the queue. At most MAX_SAFE_LINKS athletes. The
 * database checks the same rule again (`admin_link_safe_wikidata`).
 */
export function safeWikidataLinks(reviews: LinkToReview[]): SafeLink[] {
  const sure = reviews.flatMap((a): SafeLink[] => {
    const [only, ...others] = a.candidates;
    const key = nameKey(a.name);
    if (!only || others.length > 0 || key === "") return [];
    if (nameKey(only.label) !== key || only.countryCode?.trim() !== a.countryCode.trim()) return [];
    return [{ athleteId: a.athleteId, wikidataId: only.wikidataId }];
  });
  const count = new Map<string, number>();
  for (const { wikidataId } of sure) count.set(wikidataId, (count.get(wikidataId) ?? 0) + 1);
  return sure.filter((s) => count.get(s.wikidataId) === 1).slice(0, MAX_SAFE_LINKS);
}
