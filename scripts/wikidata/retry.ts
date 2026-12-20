// #1391: a run that fails because Wikidata is unavailable starts over once, later in the day
// (never at once, in a loop). Any other failure ends the run.
/** Wait before the second pass: the lag of the servers has time to go. */
export const RETRY_DELAY_MS = 90 * 60 * 1000;

export async function runWithLaterRetry<T>(
  run: () => Promise<T>,
  options: {
    sleep?: (ms: number) => Promise<void>;
    delayMs?: number;
    onRetry?: (error: unknown) => void;
  } = {},
): Promise<T> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  try {
    return await run();
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== "WIKIDATA_UNAVAILABLE") throw error;
    options.onRetry?.(error);
    await sleep(options.delayMs ?? RETRY_DELAY_MS);
    return await run();
  }
}
