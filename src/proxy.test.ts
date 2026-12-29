import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Profile } from "@/application/create-profile";
import { UseCaseError } from "@/application/errors";
import { CURRENT_VERSIONS, LEGAL_TEXTS, type Acceptance } from "@/domain/consent";
import type { CurrentUser } from "@/infra";

import { readProxiedSession, SESSION_HEADER } from "./app/proxied-session";

const auth = vi.hoisted(() => ({
  user: null as CurrentUser | null,
  profile: null as Profile | null,
  consents: [] as Acceptance[] | "broken",
  userChecks: 0,
}));

vi.mock("@/infra", () => ({
  createSessionClient: () => ({}),
  readCurrentUser: async () => {
    auth.userChecks += 1;
    return auth.user;
  },
  createSupabaseProfileRepository: () => ({ find: async () => auth.profile }),
  createSupabaseConsentRepository: () => ({
    listMine: async () => {
      if (auth.consents === "broken") throw new UseCaseError("CONSENTS_UNAVAILABLE");
      return auth.consents;
    },
  }),
}));

/** Both texts accepted in their versions in force. */
const upToDate: Acceptance[] = LEGAL_TEXTS.map((text) => ({
  text,
  version: CURRENT_VERSIONS[text],
  acceptedAt: new Date("2026-12-06T10:00:00Z"),
}));

const { proxy } = await import("./proxy");

const player: CurrentUser = { userId: "u-1", email: "élodie@example.test" };
const profile: Profile = {
  userId: "u-1",
  pseudo: "Sprinteuse",
  bib: { number: 7, color: "blue" },
  ageConfirmedAt: new Date("2026-01-02T03:04:05.000Z"),
};

/** The request headers the proxy hands to the page (Next.js forwards them this way). */
function forwardedTo(response: Response): Headers {
  const names = response.headers.get("x-middleware-override-headers")?.split(",") ?? [];
  const headers = new Headers();
  for (const name of names) {
    const value = response.headers.get(`x-middleware-request-${name}`);
    if (value !== null) headers.set(name, value);
  }
  return headers;
}

function request(path: string, init: { method?: string; headers?: Record<string, string> } = {}) {
  return new NextRequest(new URL(path, "http://localhost"), init);
}

const forged = encodeURIComponent(JSON.stringify({ user: player }));

describe("proxy", () => {
  beforeEach(() => {
    auth.user = null;
    auth.profile = null;
    auth.consents = upToDate;
    auth.userChecks = 0;
  });

  it("tells the page a visitor is a visitor, even with a forged session header", async () => {
    const response = await proxy(request("/", { headers: { [SESSION_HEADER]: forged } }));

    expect(readProxiedSession(forwardedTo(response))).toEqual({ user: null });
  });

  it("hands the page the user and the profile it checked, once", async () => {
    auth.user = player;
    auth.profile = profile;

    const response = await proxy(request("/profil"));

    expect(readProxiedSession(forwardedTo(response))).toEqual({ user: player, profile });
    expect(auth.userChecks).toBe(1);
  });

  it("hands the user without profile on a page that does not need one", async () => {
    auth.user = player;

    const response = await proxy(request("/connexion"));

    expect(readProxiedSession(forwardedTo(response))).toEqual({ user: player });
  });

  it("sends a player who has not accepted the texts in force to « Nos règles ont changé »", async () => {
    auth.user = player;
    auth.profile = profile;
    auth.consents = [];

    const response = await proxy(request("/epreuves/100m-hommes?vue=pronos"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/nouvelles-regles?next=%2Fepreuves%2F100m-hommes%3Fvue%3Dpronos",
    );
  });

  // #3041: replayed from the browser's cache by the back button, it looped with the page it leads to.
  it("never lets the browser keep the redirect to « Nos règles ont changé »", async () => {
    auth.user = player;
    auth.profile = profile;
    auth.consents = [];

    const response = await proxy(request("/ligues"));

    expect(response.headers.get("location")).toContain("/nouvelles-regles");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("never lets the browser keep the redirect to the welcome page", async () => {
    auth.user = player;

    const response = await proxy(request("/"));

    expect(response.headers.get("location")).toContain("/bienvenue");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("lets a player who has not accepted read the texts or delete their account", async () => {
    auth.user = player;
    auth.profile = profile;
    auth.consents = [];

    for (const path of ["/nouvelles-regles", "/conditions-utilisation", "/profil/supprimer"]) {
      expect((await proxy(request(path))).status).toBe(200);
    }
  });

  it("lets the page load when the consents cannot be read", async () => {
    auth.user = player;
    auth.profile = profile;
    auth.consents = "broken";

    expect((await proxy(request("/profil"))).status).toBe(200);
  });

  it("drops a forged session header on a server action, which checks the user again", async () => {
    const response = await proxy(
      request("/profil", { method: "POST", headers: { [SESSION_HEADER]: forged } }),
    );

    expect(readProxiedSession(forwardedTo(response))).toBeUndefined();
  });

  describe("on the production Vercel address", () => {
    beforeEach(() => {
      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.frenchtrackprono.com");
    });
    afterEach(() => vi.unstubAllEnvs());

    it("redirects to the same page on the site address, before checking the user", async () => {
      const response = await proxy(
        new NextRequest("https://french-track-prono.vercel.app/connexion?next=%2Fligues"),
      );

      expect(response.status).toBe(308);
      expect(response.headers.get("location")).toBe(
        "https://www.frenchtrackprono.com/connexion?next=%2Fligues",
      );
      expect(auth.userChecks).toBe(0);
    });

    it("serves the site address as usual", async () => {
      const response = await proxy(new NextRequest("https://www.frenchtrackprono.com/connexion"));

      expect(response.status).toBe(200);
    });
  });
});
