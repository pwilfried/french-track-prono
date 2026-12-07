import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";

import { createInMemoryErrorCounter } from "../in-memory/error-counter";
import { createSentryErrorCounter } from "./error-counter";

const answer = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe("Sentry error counter", () => {
  it("counts the errors of the production over the last 24 hours, with the read-only token", async () => {
    let asked: { url: string; auth: string | null } | null = null;
    const fetcher = (async (url: string, init?: RequestInit) => {
      asked = { url, auth: new Headers(init?.headers).get("Authorization") };
      return new Response(JSON.stringify({ data: [{ "count()": 7 }] }), { status: 200 });
    }) as typeof fetch;

    const count = await createSentryErrorCounter(
      { token: "read-token", org: "ftp", project: "web" },
      fetcher,
    ).lastDay();

    expect(count).toBe(7);
    const url = new URL(asked!.url);
    expect(url.origin + url.pathname).toBe("https://de.sentry.io/api/0/organizations/ftp/events/");
    expect(url.searchParams.get("dataset")).toBe("errors");
    expect(url.searchParams.get("statsPeriod")).toBe("24h");
    expect(url.searchParams.get("environment")).toBe("production");
    expect(url.searchParams.get("project")).toBe("web");
    expect(asked!.auth).toBe("Bearer read-token");
  });

  it("gives no count without a token or an organization", async () => {
    expect(await createSentryErrorCounter({ token: "", org: "ftp" }).lastDay()).toBeNull();
    expect(await createSentryErrorCounter({ token: "t", org: "" }).lastDay()).toBeNull();
  });

  it("fails with a code when Sentry turns the token down", async () => {
    await expect(
      createSentryErrorCounter({ token: "t", org: "ftp" }, answer(403, {})).lastDay(),
    ).rejects.toEqual(new UseCaseError("ERROR_COUNT_UNAVAILABLE"));
  });

  it("has a fake that answers a set count", async () => {
    expect(await createInMemoryErrorCounter(3).lastDay()).toBe(3);
    expect(await createInMemoryErrorCounter(null).lastDay()).toBeNull();
  });
});
