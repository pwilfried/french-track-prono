import { describe, expect, it } from "vitest";

import type { WorldAthleticsSource } from "@/application/world-athletics-update";

/** Armand Duplantis on World Athletics (his current id, also given by Wikidata P1146). */
export const DUPLANTIS_WORLD_ATHLETICS = "14679502";
/** An id with no athlete behind it. */
export const NO_ATHLETE = "99999999999";

/** Contract of the WorldAthleticsSource port (#1392), run against the fake AND the site. */
export function worldAthleticsSourceContract(name: string, source: () => WorldAthleticsSource) {
  // The real adapter waits 2 s between two requests.
  describe(`WorldAthleticsSource contract: ${name}`, { timeout: 60_000 }, () => {
    it("reads the page of an athlete: name, country, and a PB with its surface", async () => {
      const page = await source().readPage(DUPLANTIS_WORLD_ATHLETICS);
      expect(page).toMatchObject({ id: DUPLANTIS_WORLD_ATHLETICS, countryCode: "SWE" });
      expect(page?.name.toUpperCase()).toContain("DUPLANTIS");
      expect(page?.disciplines).toContain("Saut à la perche");
      expect(page?.personalBests.find((m) => m.discipline === "Saut à la perche")).toMatchObject({
        surface: expect.stringMatching(/^(indoor|outdoor)$/),
        value: expect.any(Number),
      });
    });

    it("answers null for an id with no athlete", async () => {
      expect(await source().readPage(NO_ATHLETE)).toBeNull();
    });
  });
}
