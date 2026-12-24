import { describe, expect, it } from "vitest";

import { captureOrder, redirectedToSecondFactor, routesToCapture } from "../ui-shots/routes";

describe("ui-shots routes (#2305)", () => {
  it("flags a back-office page that ends on the second factor page", () => {
    expect(redirectedToSecondFactor("/admin/bareme", "/admin/securite")).toBe(true);
  });

  it("does not flag the second factor page itself, nor a page that stays put", () => {
    expect(redirectedToSecondFactor("/admin/securite", "/admin/securite")).toBe(false);
    expect(redirectedToSecondFactor("/admin/bareme", "/admin/bareme")).toBe(false);
    expect(redirectedToSecondFactor("/classement", "/connexion")).toBe(false);
  });

  it("captures the second factor page first, before the factor is passed", () => {
    expect(captureOrder(["/admin", "/admin/securite", "/classement"])).toEqual([
      "/admin/securite",
      "/admin",
      "/classement",
    ]);
  });

  it("keeps the touched pages, within the cap, when the capture itself is unchanged", () => {
    const touched = ["/a", "/b", "/c"];
    expect(routesToCapture(["src/app/a/page.tsx"], touched, ["/admin"], 2)).toEqual({
      routes: ["/a", "/b"],
      skipped: 1,
    });
  });

  it("captures every back-office page, without a cap, when the PR changes the capture", () => {
    expect(
      routesToCapture(["ui-shots/shots.spec.ts"], ["/classement"], ["/admin", "/admin/bareme"], 1),
    ).toEqual({ routes: ["/admin", "/admin/bareme", "/classement"], skipped: 0 });
  });
});
