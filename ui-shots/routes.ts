/** Which pages the ui-shots job captures, and in which order (#454, #2305). */

export const SECOND_FACTOR = "/admin/securite";

export const isAdminRoute = (route: string) => route === "/admin" || route.startsWith("/admin/");

/**
 * A back-office page that ends on the second factor page shows that page, not itself: the shot
 * is useless. The second factor page itself is the exception.
 */
export const redirectedToSecondFactor = (route: string, pathname: string) =>
  route !== SECOND_FACTOR && pathname === SECOND_FACTOR;

/** The second factor page first: once the capture account has passed it, it sends them on. */
export const captureOrder = (routes: string[]) => [
  ...routes.filter((r) => r === SECOND_FACTOR),
  ...routes.filter((r) => r !== SECOND_FACTOR),
];

/**
 * The touched pages, within the cap. A PR that changes the capture itself (ui-shots/) captures
 * every back-office page too, without a cap, so its own run shows that the capture still works.
 */
export function routesToCapture(
  changedFiles: string[],
  touched: string[],
  adminRoutes: string[],
  cap: number,
): { routes: string[]; skipped: number } {
  if (changedFiles.some((f) => f.startsWith("ui-shots/")))
    return { routes: [...new Set([...adminRoutes, ...touched])].sort(), skipped: 0 };
  return { routes: touched.slice(0, cap), skipped: Math.max(0, touched.length - cap) };
}
