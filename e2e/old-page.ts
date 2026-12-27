import type { Page } from "@playwright/test";

/**
 * Makes `page` behave as one left open during a release (#2652): from now on its Server Actions
 * carry ids the server does not know (well formed, as those of another build). The server's real
 * answer goes back to the page.
 */
export async function leaveOpenDuringRelease(page: Page) {
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    const action = headers["next-action"];
    if (!action) return route.fallback();
    // The first two characters say what the action is; the rest is its hash.
    const unknown = action.slice(0, 2) + "0".repeat(action.length - 2);
    await route.continue({ headers: { ...headers, "next-action": unknown } });
  });
}
