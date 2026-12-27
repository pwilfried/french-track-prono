import * as Sentry from "@sentry/nextjs";

import { UseCaseError } from "@/application/errors";

import { noticeNewVersion } from "./new-version";

/**
 * Sends to Sentry an error a catch block would otherwise hide (#195). Not sent: a UseCaseError (a
 * player's mistake, or an outage already reported by onUnavailable) and a share the player
 * cancelled. A no-op while Sentry is off. An action refused because the page comes from an earlier
 * release also opens « Une nouvelle version est en ligne » (#2652).
 */
export function reportError(error: unknown, where: string): void {
  if (error instanceof UseCaseError) return;
  if (error instanceof DOMException && error.name === "AbortError") return;
  noticeNewVersion(error);
  Sentry.captureException(error, { tags: { where } });
}
