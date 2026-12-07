import type { PredictionChip } from "./prediction-chips";

/** The URL value of each chip (`?puce=`). */
export const CHIP_PARAM: Record<PredictionChip, string> = {
  todo: "a-faire",
  placed: "poses",
  scored: "corriges",
};

/** The link to « Mes pronos » on a chip, with the competition and page of « Corrigés » (#1347). */
export function myPredictionsHref(
  chip: PredictionChip,
  options: { competition?: string | null; page?: number } = {},
): string {
  const query = new URLSearchParams({ puce: CHIP_PARAM[chip] });
  if (chip === "scored" && options.competition) query.set("competition", options.competition);
  if (chip === "scored" && options.page && options.page > 1)
    query.set("page", String(options.page));
  return `/mes-pronos?${query}`;
}
