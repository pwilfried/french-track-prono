// After signing in without a page asked for, a player lands on the home (#369).
const DEFAULT_FALLBACK = "/";

/**
 * Accepts only a path inside the app ("/something", optionally with a query).
 * Anything else (other sites, protocol-relative URLs, backslashes, control characters,
 * encoded slashes at the start, dots that resolve to "//site") is replaced by the fallback.
 * So is a list, which Next.js gives for a parameter written twice in the address (#2875).
 */
export function safeRedirectPath(
  input: string | string[] | null | undefined,
  fallback: string = DEFAULT_FALLBACK,
): string {
  if (typeof input !== "string" || !input.startsWith("/")) return fallback;
  if (input.startsWith("//") || input.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(input)) return fallback;
  if (/^\/(%2f|%5c)/i.test(input)) return fallback;
  try {
    const resolved = new URL(input, "http://app.test");
    if (resolved.origin !== "http://app.test") return fallback;
    // "/.//site" resolves to the path "//site", which a browser reads as another site (#2860).
    if (resolved.pathname.startsWith("//")) return fallback;
  } catch {
    return fallback;
  }
  return input;
}

/** The slug of the event page a path points to (`/epreuves/<slug>`), null for any other page. */
export function eventSlugOfPath(path: string): string | null {
  const match = /^\/epreuves\/([^/?#]+)\/?(?:[?#].*)?$/.exec(path);
  return match ? match[1] : null;
}

/**
 * Where the back link of an athlete's page leads when he was opened from a podium being built
 * (#699): the event page `from` points to, or null when `from` is anything else.
 */
export function eventReturnPath(from: string | null | undefined): string | null {
  const path = safeRedirectPath(from, "");
  const slug = path ? eventSlugOfPath(path) : null;
  return slug && /^[a-z0-9-]+$/i.test(slug) ? `/epreuves/${slug}` : null;
}

/**
 * Where the back link of an athlete's page leads when opened from a Manager league (catalogue,
 * bids, team, #679): that page, query included; null for any other page.
 */
export function managerReturnPath(from: string | null | undefined): string | null {
  const path = safeRedirectPath(from, "");
  return /^\/manager\/[^/?#]+\//.test(path) ? path : null;
}

/**
 * Where the back link of an athlete's page leads when opened from the Athletes view (#1345): that
 * list, search and filters included; null for any other page.
 */
export function athletesReturnPath(from: string | null | undefined): string | null {
  const path = safeRedirectPath(from, "");
  return /^\/athletes(\?|$)/.test(path) ? path : null;
}

/** The address of an athlete's page opened from the page `from`, so its back link returns there. */
export function athleteHref(slug: string, from: string): string {
  return `/athletes/${slug}?from=${encodeURIComponent(from)}`;
}
