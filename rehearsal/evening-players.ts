// The phones of a full evening (rehearsal/evening.ts, #2369): a Supabase client per player, as the
// app makes one per page, and a meter of what they wait for.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "../src/application/errors";
import { limitedFetch } from "../src/infra/supabase/limited-fetch";
import { percentile } from "./evening-checks";
import { sessionOf } from "./evening-world";

/** « refused »: the game said no, with its reason. « failed »: no answer, or no answer in time. */
export type Answer<T> =
  { kind: "ok"; value: T } | { kind: "refused"; code: string } | { kind: "failed"; code: string };

/** The codes that mean « try again », not « no ». */
const NO_ANSWER = /UNAVAILABLE|OFFLINE|CONNECTION/;

/**
 * Requests in flight for everybody together. The door of the local Supabase (Kong) holds 512
 * connections, two per request, and drops the others without an answer: a limit of this machine,
 * not of the app. The rest waits here, and that wait counts in the time of the action.
 */
const AT_THE_DOOR = 200;

type Times = { ms: number[]; refused: Map<string, number>; failed: Map<string, number> };
const count = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);

/** How long each action took, and how it ended; and each request, with what the API said of it. */
export class Meter {
  private actions = new Map<string, Times>();
  private requests = new Map<string, number[]>();
  /** The requests that broke: « 500 57014 /rest/v1/rpc/… » and how many times. */
  readonly broken = new Map<string, number>();

  async time<T>(action: string, run: () => Promise<T>): Promise<Answer<T>> {
    const times: Times = this.actions.get(action) ?? {
      ms: [],
      refused: new Map(),
      failed: new Map(),
    };
    this.actions.set(action, times);
    const from = performance.now();
    try {
      const value = await run();
      return { kind: "ok", value };
    } catch (error) {
      const code = error instanceof UseCaseError ? error.code : String(error);
      const failed = !(error instanceof UseCaseError) || NO_ANSWER.test(code);
      count(failed ? times.failed : times.refused, code);
      return { kind: failed ? "failed" : "refused", code };
    } finally {
      times.ms.push(performance.now() - from);
    }
  }

  /** `fetch`, a limited number at once, each one's time and server errors noted. */
  readonly fetch = limitedFetch(AT_THE_DOOR, async (input, init) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    const from = performance.now();
    try {
      const response = await fetch(input, init);
      if (response.status >= 500) {
        const body = await response.clone().text();
        const code = /"code":\s*"(\w+)"/.exec(body)?.[1] ?? "";
        count(this.broken, `${response.status} ${code} ${path}`);
      }
      return response;
    } catch (error) {
      const cause = (error as { cause?: { code?: string } }).cause?.code ?? "";
      count(this.broken, `no answer ${cause} ${path}`);
      throw error;
    } finally {
      const key = `${init?.method ?? "GET"} ${path}`;
      if (!this.requests.has(key)) this.requests.set(key, []);
      this.requests.get(key)!.push(performance.now() - from);
    }
  });

  rows() {
    return [...this.actions].map(([action, { ms, refused, failed }]) => ({
      action,
      times: ms.length,
      median: Math.round(percentile(ms, 50)),
      p95: Math.round(percentile(ms, 95)),
      max: Math.round(percentile(ms, 100)),
      refused: Object.fromEntries(refused),
      failed: Object.fromEntries(failed),
    }));
  }

  /** The requests that waited the longest, by their 95th percentile. */
  slowest(most: number) {
    return [...this.requests]
      .map(([request, ms]) => ({
        request,
        times: ms.length,
        median: Math.round(percentile(ms, 50)),
        p95: Math.round(percentile(ms, 95)),
      }))
      .sort((a, b) => b.p95 - a.p95)
      .slice(0, most);
  }
}

/** The client of a player, limited to the same number of requests at once as in the app. */
export function phoneOf(player: number, meter: Meter): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: { Authorization: `Bearer ${sessionOf(player)}` },
        fetch: limitedFetch(undefined, meter.fetch),
      },
    },
  );
}
