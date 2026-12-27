/** Which pages the ui-shots job captures, and in which order (#454, #2305). */

import { messages } from "../src/app/messages.fr";

export const SECOND_FACTOR = "/admin/securite";

export const isAdminRoute = (route: string) => route === "/admin" || route.startsWith("/admin/");

/**
 * A back-office page that ends on the second factor page shows that page, not itself: the shot
 * is useless. The second factor page itself is the exception.
 */
export const redirectedToSecondFactor = (route: string, pathname: string) =>
  route !== SECOND_FACTOR && pathname === SECOND_FACTOR;

/**
 * A page that answers "not found" shows the 404 page, not itself (#2429). Next.js may stream it
 * with a 200 status, so its title counts too.
 */
export const landedOnNotFound = (status: number | undefined, title: string) =>
  status === 404 || title.startsWith(messages.notFound.title);

/** What a dynamic segment needs as example value, keyed by the segment and the one before it. */
export type SegmentKind =
  "competition" | "event" | "athlete" | "club" | "league" | "invite" | "evening" | "player";

export function segmentKind(parent: string, segment: string): SegmentKind | undefined {
  switch (`${parent}/${segment}`) {
    case "competitions/[slug]":
      return "competition";
    // The pages of one event of the back-office take the event's slug, not the competition's.
    case "admin/[slug]":
    case "epreuves/[slug]":
      return "event";
    case "athletes/[slug]":
      return "athlete";
    case "clubs/[id]":
      return "club";
    case "ligues/[id]":
      return "league";
    case "rejoindre/[code]":
      return "invite";
    case "joueurs/[id]":
      return "player";
    // A Manager express evening, in the back-office and for the players (#2647).
    case "express/[id]":
      return "evening";
    default:
      return undefined;
  }
}

/** The summary line of a captured page, with what makes its shot useless. */
export function captureLine(
  url: string,
  name: string,
  problems: { secondFactor: boolean; notFound: boolean },
): string {
  const notes = [
    problems.secondFactor ? "renvoyée vers la double vérification" : undefined,
    problems.notFound ? "page introuvable (404)" : undefined,
  ].filter(Boolean);
  return notes.length === 0
    ? `- \`${url}\` : ${name}`
    : `- \`${url}\` : ${name} (${notes.join(", ")} : capture inutile)`;
}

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
