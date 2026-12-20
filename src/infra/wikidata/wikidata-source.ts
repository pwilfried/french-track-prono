import { UseCaseError } from "@/application/errors";
import type { WikidataSource } from "@/application/wikidata-link";
import { LABEL_LANGUAGES, type WikidataEntity } from "@/domain/wikidata-match";

export const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
/** Wikidata's rules: name the project and give a contact, here the repository. */
export const WIKIDATA_USER_AGENT =
  "french-track-prono/1.0 (https://github.com/pwilfried/french-track-prono)";
/** wbgetentities reads at most 50 ids a request. */
export const WIKIDATA_BATCH = 50;
/** One request a second at most. */
export const WIKIDATA_INTERVAL_MS = 1000;
/** Wikidata answers "maxlag" when its servers lag more than this many seconds. */
export const WIKIDATA_MAXLAG = 5;
/** Tries of a request turned down for lag (or 429, 503) before giving up: about 2.5 min at most. */
export const WIKIDATA_TRIES = 6;
/**
 * Longest Retry-After obeyed for one wait, in seconds. The default backoff peaks at 80 s, so 120 s
 * lets a normal "busy" answer through; a longer one (600, 3600…) means an outage, and sleeping on
 * it would hold the weekly job (180 min) for hours: the call fails with WIKIDATA_UNAVAILABLE
 * instead and the job moves on to the next athlete.
 */
export const WIKIDATA_MAX_WAIT_S = 120;
/** Total waiting for one call, in seconds: the 155 s of the default backoff, with room to spare. */
export const WIKIDATA_WAIT_BUDGET_S = 300;

/**
 * Longest wait for one Wikidata request. The API answers in well under a second, a heavy
 * wbgetentities batch of 50 items in a few; 15 s leaves room for a slow server while a hanging
 * one cannot hold the back-office page until the platform kills it.
 */
export const WIKIDATA_TIMEOUT_MS = 15_000;

export type WikidataHttp = {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
};

type Answer = {
  error?: { code?: string; info?: string; id?: string };
  search?: { id: string }[];
  entities?: Record<string, WikidataEntity & { missing?: string }>;
};

const timedOut = () => new UseCaseError("WIKIDATA_TIMEOUT", { cause: "no answer in time" });
const unavailable = (cause: string) => new UseCaseError("WIKIDATA_UNAVAILABLE", { cause });

/** The message of a failed fetch, with its low-level cause (DNS, TLS, reset…) when there is one. */
function networkMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const inner = error instanceof Error ? error.cause : undefined;
  const detail = inner instanceof Error ? inner.message : undefined;
  return detail ? `${message} (${detail})` : message;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Adapter of the WikidataSource port on the Wikidata API (wbsearchentities, wbgetentities).
 * Requests go one after the other, at least a second apart, with maxlag=5: a lagged answer is
 * retried after the wait Wikidata asks for. A failure throws WIKIDATA_UNAVAILABLE, its cause
 * (HTTP status, API error code, Retry-After or network message) kept for the logs.
 */
export function createWikidataSource(http: WikidataHttp = {}): WikidataSource {
  const send = http.fetch ?? fetch;
  const sleep = http.sleep ?? wait;
  const now = http.now ?? Date.now;
  const timeoutMs = http.timeoutMs ?? WIKIDATA_TIMEOUT_MS;
  let queue: Promise<unknown> = Promise.resolve();
  let lastSent = -Infinity;

  async function once(params: Record<string, string>): Promise<Answer> {
    const url = new URL(WIKIDATA_API);
    const query = {
      ...params,
      format: "json",
      formatversion: "1",
      maxlag: String(WIKIDATA_MAXLAG),
    };
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    let waitedS = 0;
    for (let attempt = 1; ; attempt++) {
      const pause = lastSent + WIKIDATA_INTERVAL_MS - now();
      if (pause > 0) await sleep(pause);
      lastSent = now();
      let response: Response;
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        // The race also ends a fetch that ignores the signal.
        response = await Promise.race([
          send(url, {
            headers: { "User-Agent": WIKIDATA_USER_AGENT, "Api-User-Agent": WIKIDATA_USER_AGENT },
            signal,
          }),
          new Promise<never>((_, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
          ),
        ]);
      } catch (error) {
        if (signal.aborted) throw timedOut();
        throw unavailable(`network: ${networkMessage(error)}`);
      }
      let answer: Answer | null = null;
      if (response.ok) {
        try {
          answer = (await response.json()) as Answer;
        } catch {
          if (signal.aborted) throw timedOut();
          throw unavailable(`HTTP ${response.status}, not JSON`);
        }
      }
      const apiError = answer?.error?.code;
      const busy =
        apiError === "maxlag" ||
        apiError === "cirrussearch-too-busy-error" ||
        response.status === 429 ||
        response.status === 503;
      const retryAfter = Number(response.headers.get("Retry-After"));
      const waitFor = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null;
      // No Retry-After (a 429 or 503 of the Wikimedia servers): 5 s, then twice as long each time.
      const delayS = waitFor ?? WIKIDATA_MAXLAG * 2 ** (attempt - 1);
      const tooLong = delayS > WIKIDATA_MAX_WAIT_S || waitedS + delayS > WIKIDATA_WAIT_BUDGET_S;
      if (busy && attempt < WIKIDATA_TRIES && !tooLong) {
        waitedS += delayS;
        await sleep(delayS * 1000);
        continue;
      }
      if (!answer || (answer.error && apiError !== "no-such-entity")) {
        throw unavailable(
          [
            `HTTP ${response.status}`,
            apiError !== undefined ? `API error ${apiError}` : null,
            waitFor !== null ? `Retry-After ${waitFor}` : null,
            busy ? `after ${attempt} tries` : null,
            busy && attempt < WIKIDATA_TRIES && tooLong ? "wait too long, gave up" : null,
          ]
            .filter((part) => part !== null)
            .join(", "),
        );
      }
      return answer;
    }
  }

  /** Serial: a request starts once the one before is over. */
  function request(params: Record<string, string>): Promise<Answer> {
    const next = queue.then(() => once(params));
    queue = next.catch(() => undefined);
    return next;
  }

  return {
    async search(name, language, limit) {
      const answer = await request({
        action: "wbsearchentities",
        search: name,
        language,
        uselang: language,
        type: "item",
        limit: String(limit),
      });
      return (answer.search ?? []).map((hit) => hit.id);
    },
    async getEntities(ids) {
      const entities: WikidataEntity[] = [];
      for (let start = 0; start < ids.length; start += WIKIDATA_BATCH) {
        let batch = ids.slice(start, start + WIKIDATA_BATCH);
        while (batch.length > 0) {
          const answer = await request({
            action: "wbgetentities",
            ids: batch.join("|"),
            props: "labels|descriptions|aliases|claims|sitelinks",
            languages: LABEL_LANGUAGES.join("|"),
            sitefilter: "frwiki|enwiki",
          });
          // An unknown id fails the whole batch: read the batch again without it.
          const unknown = answer.error?.id;
          if (unknown !== undefined) {
            if (!batch.includes(unknown)) throw unavailable("unknown id outside the batch");
            batch = batch.filter((id) => id !== unknown);
            continue;
          }
          // A merged item comes back under the id it was merged into.
          for (const entity of Object.values(answer.entities ?? {})) {
            if (entity.missing === undefined) entities.push(entity);
          }
          break;
        }
      }
      return entities;
    },
  };
}
