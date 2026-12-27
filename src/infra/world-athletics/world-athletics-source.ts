import { UseCaseError } from "@/application/errors";
import type { WorldAthleticsSource } from "@/application/world-athletics-update";
import { readWorldAthleticsPage } from "@/domain/world-athletics";

import { robotsAllows } from "./robots";

export const WORLD_ATHLETICS_SITE = "https://www.worldathletics.org";
/** Agreement of World Athletics (#1392): the project named, with its contact address. */
export const WORLD_ATHLETICS_AGENT = "french-track-prono";
export const WORLD_ATHLETICS_USER_AGENT = `${WORLD_ATHLETICS_AGENT}/1.0 (+https://github.com/pwilfried/french-track-prono; frenchtrackprono@gmail.com)`;
/** One request every 2 s at most, robots.txt included. */
export const WORLD_ATHLETICS_INTERVAL_MS = 2000;
/** A page weighs about 400 kB; 30 s leaves room for a slow answer. */
export const WORLD_ATHLETICS_TIMEOUT_MS = 30_000;
/** Waits before the new tries of a request the network lost or left unanswered (#2503). */
export const WORLD_ATHLETICS_RETRY_DELAYS_MS = [10_000, 30_000];

/** The bests page of an athlete: PB and SB tables. The name part of the address is not needed. */
export const worldAthleticsPagePath = (id: string) => `/en/athletes/_-${id}/bests`;
/** The same page, for the admin to open in their browser. */
export const worldAthleticsPageUrl = (id: string) =>
  `${WORLD_ATHLETICS_SITE}${worldAthleticsPagePath(id)}`;

export type WorldAthleticsHttp = {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
};

const unavailable = (cause: string) => new UseCaseError("WORLD_ATHLETICS_UNAVAILABLE", { cause });
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Adapter of the WorldAthleticsSource port on the public site. Requests go one after the other,
 * 2 s apart at least, with an identifiable User-Agent; robots.txt is read once, first, and a page
 * it disallows is never asked for. A network failure or a timeout is tried again twice, after a
 * longer wait; then, or at once on a 429 or a 403 (World Athletics says stop) or another HTTP
 * error, WORLD_ATHLETICS_UNAVAILABLE is thrown: the run stops and nothing is erased. A 404, or a
 * page without an athlete, answers null.
 */
export function createWorldAthleticsSource(http: WorldAthleticsHttp = {}): WorldAthleticsSource {
  const send = http.fetch ?? fetch;
  const sleep = http.sleep ?? wait;
  const now = http.now ?? Date.now;
  const timeoutMs = http.timeoutMs ?? WORLD_ATHLETICS_TIMEOUT_MS;
  let lastSent = -Infinity;
  let queue: Promise<unknown> = Promise.resolve();
  let robots: Promise<string> | null = null;

  /** One request: its status and body. Throws what the network threw, body cut included. */
  async function once(path: string): Promise<{ status: number; body: string }> {
    const due = lastSent + WORLD_ATHLETICS_INTERVAL_MS - now();
    if (due > 0) await sleep(due);
    lastSent = now();
    const response = await send(`${WORLD_ATHLETICS_SITE}${path}`, {
      headers: { "User-Agent": WORLD_ATHLETICS_USER_AGENT, Accept: "text/html,text/plain" },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, body: response.ok ? await response.text() : "" };
  }

  async function get(path: string): Promise<{ status: number; body: string }> {
    for (let attempt = 0; ; attempt++) {
      let answer: { status: number; body: string };
      try {
        answer = await once(path);
      } catch (error) {
        if (attempt < WORLD_ATHLETICS_RETRY_DELAYS_MS.length) {
          await sleep(WORLD_ATHLETICS_RETRY_DELAYS_MS[attempt]);
          continue;
        }
        throw unavailable(`network: ${error instanceof Error ? error.message : String(error)}`);
      }
      const ok = answer.status >= 200 && answer.status < 300;
      if (!ok && answer.status !== 404) throw unavailable(`HTTP ${answer.status}`);
      return answer;
    }
  }

  function serial<T>(run: () => Promise<T>): Promise<T> {
    const next = queue.then(run, run);
    queue = next.catch(() => undefined);
    return next;
  }

  return {
    readPage(id) {
      return serial(async () => {
        if (!/^[1-9]\d{0,11}$/.test(id)) return null;
        robots ??= get("/robots.txt").then((answer) => answer.body);
        const path = worldAthleticsPagePath(id);
        if (!robotsAllows(await robots, WORLD_ATHLETICS_AGENT, path)) {
          throw unavailable("robots.txt disallows the athlete pages");
        }
        const answer = await get(path);
        if (answer.status === 404) return null;
        return readWorldAthleticsPage(answer.body);
      });
    },
  };
}
