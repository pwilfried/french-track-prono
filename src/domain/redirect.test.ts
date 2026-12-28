import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  athleteHref,
  athletesReturnPath,
  eventReturnPath,
  eventSlugOfPath,
  managerReturnPath,
  safeRedirectPath,
} from "./redirect";

describe("eventSlugOfPath", () => {
  it.each([
    ["/epreuves/100m-femmes", "100m-femmes"],
    ["/epreuves/100m-femmes?tab=resultat", "100m-femmes"],
    ["/epreuves/100m-femmes#podium", "100m-femmes"],
    ["/epreuves/100m-femmes/", "100m-femmes"],
  ])("finds the event of %j", (path, slug) => {
    expect(eventSlugOfPath(path)).toBe(slug);
  });

  it.each(["/", "/epreuves", "/epreuves/", "/profil", "/epreuves/a/b", "/ligues/epreuves/a"])(
    "finds no event in %j",
    (path) => {
      expect(eventSlugOfPath(path)).toBeNull();
    },
  );
});

describe("safeRedirectPath", () => {
  it("keeps a path inside the app", () => {
    expect(safeRedirectPath("/epreuves/100m-hommes")).toBe("/epreuves/100m-hommes");
  });

  it("keeps the query string of an in-app path", () => {
    expect(safeRedirectPath("/epreuves?genre=F")).toBe("/epreuves?genre=F");
  });

  it("keeps an in-app path whose query holds dots and slashes", () => {
    expect(safeRedirectPath("/athletes?q=/.//x")).toBe("/athletes?q=/.//x");
  });

  it.each([
    "//evil.test",
    "https://evil.test",
    "http://evil.test/x",
    "/\\evil",
    "\\evil",
    "javascript:alert(1)",
    "epreuves",
    "",
    "/\tevil",
    "/%2F/evil",
    // Paths that become "//evil.test" once their dots are resolved (#2860).
    "/.//evil.test",
    "/a/..//evil.test",
    "/%2e//evil.test",
    "/..//evil.test",
  ])("refuses %j and falls back", (input) => {
    expect(safeRedirectPath(input)).toBe("/");
  });

  it("falls back when the value is missing", () => {
    expect(safeRedirectPath(null)).toBe("/");
    expect(safeRedirectPath(undefined)).toBe("/");
  });

  // Next.js gives a list when the address holds the same parameter twice (#2875).
  it("refuses an address given twice and falls back", () => {
    expect(safeRedirectPath(["/a", "/b"])).toBe("/");
    expect(safeRedirectPath(["/a", "/b"], "/profil")).toBe("/profil");
  });

  it("uses the given fallback", () => {
    expect(safeRedirectPath("//evil.test", "/profil")).toBe("/profil");
  });

  it("never returns something that is not an in-app path", () => {
    const dottedPath = fc
      .array(fc.constantFrom("/", ".", "..", "%2e", "evil.test"), { maxLength: 8 })
      .map((parts) => `/${parts.join("")}`);
    fc.assert(
      fc.property(fc.oneof(fc.string(), dottedPath), (input) => {
        const out = safeRedirectPath(input);
        expect(out.startsWith("/")).toBe(true);
        expect(out.startsWith("//")).toBe(false);
        expect(out.includes("\\")).toBe(false);
        const resolved = new URL(out, "http://app.test");
        expect(resolved.origin).toBe("http://app.test");
        expect(resolved.pathname.startsWith("//")).toBe(false);
      }),
    );
  });
});

describe("eventReturnPath", () => {
  it("keeps the page of an event", () => {
    expect(eventReturnPath("/epreuves/100m-femmes")).toBe("/epreuves/100m-femmes");
    expect(eventReturnPath("/epreuves/100m-femmes/")).toBe("/epreuves/100m-femmes");
    expect(eventReturnPath("/epreuves/100m-femmes#podium")).toBe("/epreuves/100m-femmes");
  });

  it.each([
    undefined,
    null,
    "",
    "/competitions",
    "/epreuves",
    "/epreuves/a/b",
    "https://evil.test/epreuves/x",
    "//evil.test/epreuves/x",
    "/\\evil.test/epreuves/x",
    "javascript:alert(1)",
  ])("refuses %j", (input) => {
    expect(eventReturnPath(input)).toBeNull();
  });

  it("only ever returns an event page of the app", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const out = eventReturnPath(input);
        if (out !== null) expect(out).toMatch(/^\/epreuves\/[^/?#\\]+$/);
      }),
    );
  });
});

describe("managerReturnPath", () => {
  it("keeps a page of a Manager league", () => {
    expect(managerReturnPath("/manager/abc/catalogue?q=lea&page=2")).toBe(
      "/manager/abc/catalogue?q=lea&page=2",
    );
    expect(managerReturnPath("/manager/abc/equipe")).toBe("/manager/abc/equipe");
  });

  it.each([
    undefined,
    null,
    "",
    "/manager",
    "/competitions",
    "https://evil.test/manager/x",
    "//evil.test/manager/x",
  ])("refuses %j", (input) => {
    expect(managerReturnPath(input)).toBeNull();
  });
});

describe("athletesReturnPath", () => {
  it("keeps the Athletes view with its filters", () => {
    expect(athletesReturnPath("/athletes")).toBe("/athletes");
    expect(athletesReturnPath("/athletes?famille=chat&tri=nom")).toBe(
      "/athletes?famille=chat&tri=nom",
    );
  });

  it.each([null, "/athletes/sha-carri-richardson", "/athletesx", "//evil.test/athletes"])(
    "refuses %j",
    (input) => {
      expect(athletesReturnPath(input)).toBeNull();
    },
  );
});

describe("athleteHref", () => {
  it("opens an athlete's page and remembers the page it was opened from", () => {
    expect(athleteHref("lea-fictive", "/manager/abc/catalogue?q=lea")).toBe(
      "/athletes/lea-fictive?from=%2Fmanager%2Fabc%2Fcatalogue%3Fq%3Dlea",
    );
  });
});
