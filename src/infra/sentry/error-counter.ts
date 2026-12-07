import type { ErrorCounter } from "@/application/app-health";
import { UseCaseError } from "@/application/errors";

/** The Sentry API of the project's region (EU, as in next.config.ts). */
export const SENTRY_API = "https://de.sentry.io/api/0";

/**
 * The errors of the production in the last 24 hours (#1294), read on the server with a read-only
 * token (scope `org:read`, Vercel variable SENTRY_READ_TOKEN, docs/sentry.md). Without a token or
 * an organization, null: the dashboard links to Sentry instead.
 */
export function createSentryErrorCounter(
  config: { token?: string; org?: string; project?: string },
  fetcher: typeof fetch = fetch,
): ErrorCounter {
  return {
    async lastDay() {
      if (!config.token || !config.org) return null;
      const params = new URLSearchParams({
        field: "count()",
        dataset: "errors",
        statsPeriod: "24h",
        environment: "production",
      });
      if (config.project) params.set("project", config.project);
      let response: Response;
      try {
        response = await fetcher(
          `${SENTRY_API}/organizations/${encodeURIComponent(config.org)}/events/?${params}`,
          {
            headers: { Authorization: `Bearer ${config.token}` },
            signal: AbortSignal.timeout(5000),
            cache: "no-store",
          },
        );
      } catch {
        throw new UseCaseError("ERROR_COUNT_UNAVAILABLE", { cause: "network" });
      }
      if (!response.ok) {
        throw new UseCaseError("ERROR_COUNT_UNAVAILABLE", { cause: String(response.status) });
      }
      const body = (await response.json()) as { data?: { "count()"?: number }[] };
      const count = Number(body.data?.[0]?.["count()"] ?? 0);
      if (!Number.isFinite(count)) throw new UseCaseError("ERROR_COUNT_UNAVAILABLE");
      return count;
    },
  };
}
