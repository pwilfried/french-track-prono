import { describe, it } from "vitest";

import {
  DUPLANTIS_WORLD_ATHLETICS,
  worldAthleticsSourceContract,
} from "./contract/world-athletics-source.contract";
import { createInMemoryWorldAthleticsSource, createWorldAthleticsSource } from "./index";

worldAthleticsSourceContract("in-memory fake", () =>
  createInMemoryWorldAthleticsSource([
    {
      id: DUPLANTIS_WORLD_ATHLETICS,
      name: "Armand DUPLANTIS",
      countryCode: "SWE",
      disciplines: ["Saut à la perche"],
      personalBests: [
        {
          discipline: "Saut à la perche",
          surface: "indoor",
          mark: "6.31",
          value: 6.31,
          date: "2026-03-12",
          meeting: null,
        },
      ],
      season: 2026,
      seasonBests: [],
    },
  ]),
);

// The site is read only on demand (WORLD_ATHLETICS_LIVE=1): its agreement is for our runs, not
// for every pull request.
if (process.env.WORLD_ATHLETICS_LIVE === "1") {
  worldAthleticsSourceContract("World Athletics", () => createWorldAthleticsSource());
} else {
  describe("World Athletics source", () => {
    it.skip("is skipped: set WORLD_ATHLETICS_LIVE=1 to read the site", () => {});
  });
}
