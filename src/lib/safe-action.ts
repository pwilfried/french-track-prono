import type { ErrorCode } from "@/application/errors";

/**
 * Sends to the server and says when the network cut it (#2959): a Server Action whose `fetch` fails
 * throws, and nothing would catch it before `global-error.tsx`, which replaces the whole page.
 * `OFFLINE`: the phone had no network before sending, so nothing left it. `CONNECTION_LOST`: the
 * request, or only its answer, was lost, so nobody knows whether it was saved.
 */
export async function sendSafely<R>(send: () => Promise<R>): Promise<R | { error: ErrorCode }> {
  const offline = !navigator.onLine;
  try {
    return await send();
  } catch (error) {
    // `fetch` rejects with a TypeError, worded differently by each browser. Anything else (a
    // redirect, a page of an earlier release, an error of the server) goes on its way.
    if (!(error instanceof TypeError)) throw error;
    return { error: offline ? "OFFLINE" : "CONNECTION_LOST" };
  }
}
