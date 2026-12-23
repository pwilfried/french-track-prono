import { describe, expect, it } from "vitest";

import { getMyAthleteForms } from "./manager-scores";

describe("getMyAthleteForms", () => {
  it("gives every athlete of the team an entry, empty before the first matchday", async () => {
    const forms = await getMyAthleteForms({ scores: { season: async () => [] } }).execute({
      leagueId: "L",
      athleteIds: ["a", "b"],
    });
    expect(forms).toEqual({
      a: { average: null, form: [null, null, null, null, null] },
      b: { average: null, form: [null, null, null, null, null] },
    });
  });

  it("averages what each athlete brought on the matchdays scored", async () => {
    const season = async () => [
      {
        athletes: [
          { athleteId: "a", status: "ok" as const, total: 100 },
          { athleteId: "b", status: "dns" as const, total: 0 },
        ],
      },
    ];
    const forms = await getMyAthleteForms({ scores: { season } }).execute({
      leagueId: "L",
      athleteIds: ["a", "b"],
    });
    expect(forms.a).toEqual({ average: 100, form: [null, null, null, null, 100] });
    expect(forms.b?.average).toBeNull();
  });
});
