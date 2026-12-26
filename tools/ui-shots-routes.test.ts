import { describe, expect, it } from "vitest";

import {
  captureLine,
  captureOrder,
  landedOnNotFound,
  redirectedToSecondFactor,
  routesToCapture,
  segmentKind,
} from "../ui-shots/routes";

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

  it("gives the pages of one back-office event an event, and a competition page a competition (#2429)", () => {
    expect(segmentKind("admin", "[slug]")).toBe("event");
    expect(segmentKind("epreuves", "[slug]")).toBe("event");
    expect(segmentKind("competitions", "[slug]")).toBe("competition");
    expect(segmentKind("admin", "[unknown]")).toBeUndefined();
  });

  it("gives a Manager express evening page an evening (#2647)", () => {
    expect(segmentKind("express", "[id]")).toBe("evening");
  });

  it("gives the file of a player in the back-office a player (#1324)", () => {
    expect(segmentKind("joueurs", "[id]")).toBe("player");
  });

  it("flags a page that answers not found, by its status or by its title (#2429)", () => {
    expect(landedOnNotFound(404, "French Track")).toBe(true);
    expect(landedOnNotFound(200, "Page introuvable")).toBe(true);
    expect(landedOnNotFound(200, "French Track")).toBe(false);
    expect(landedOnNotFound(undefined, "French Track")).toBe(false);
  });

  it("says in the summary why a shot is useless (#2429)", () => {
    expect(captureLine("/admin/x", "admin-x", { secondFactor: false, notFound: false })).toBe(
      "- `/admin/x` : admin-x",
    );
    expect(captureLine("/admin/x", "admin-x", { secondFactor: false, notFound: true })).toBe(
      "- `/admin/x` : admin-x (page introuvable (404) : capture inutile)",
    );
    expect(captureLine("/admin/x", "admin-x", { secondFactor: true, notFound: false })).toBe(
      "- `/admin/x` : admin-x (renvoyée vers la double vérification : capture inutile)",
    );
  });
});
