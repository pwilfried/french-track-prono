import { nextInEvening, readEveningChain } from "@/domain/my-evening";

import type { PredictionChip } from "./prediction-chips";

/** The URL value of each chip (`?puce=`). */
export const CHIP_PARAM: Record<PredictionChip, string> = {
  todo: "a-jouer",
  placed: "poses",
  scored: "corriges",
};

/** The link to « Mes pronos » on a chip, with the competition and page of « Corrigés » (#1347). */
export function myPredictionsHref(
  chip: PredictionChip,
  options: { competition?: string | null; page?: number; all?: boolean } = {},
): string {
  const query = new URLSearchParams({ puce: CHIP_PARAM[chip] });
  if (chip === "todo" && options.all) query.set("tout", "1");
  if (chip === "scored" && options.competition) query.set("competition", options.competition);
  if (chip === "scored" && options.page && options.page > 1)
    query.set("page", String(options.page));
  return `/mes-pronos?${query}`;
}

const finalOfChain = (slug: string, chain: string[]) =>
  `/epreuves/${slug}?${new URLSearchParams({ soiree: chain.join(",") })}`;

/**
 * « Faire mes n podiums » (#1445): the first final of the evening, the others carried along so
 * that each save leads to the next one.
 */
export function eveningChainHref(slugs: string[]): string {
  return finalOfChain(slugs[0]!, slugs);
}

/** Where a save leads while chaining the evening; `last` once back to « À jouer ». */
export type ChainNext = { href: string; last: boolean };

/** Where a save of `current` leads in the chain of the URL; none outside a chain. */
export function eveningChainNext(
  param: string | undefined,
  current: string,
): ChainNext | undefined {
  const chain = readEveningChain(param);
  if (!chain.includes(current)) return undefined;
  const next = nextInEvening(chain, current);
  return next
    ? { href: finalOfChain(next, chain), last: false }
    : { href: myPredictionsHref("todo"), last: true };
}
