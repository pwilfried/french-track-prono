import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import { listMyPseudoReports, reportPseudo, type PseudoReportRepository } from "./pseudo-reports";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakeReports(outcome: "done" | "unknown" | "too_many" = "done") {
  const sent: [string, string][] = [];
  const reports: PseudoReportRepository = {
    listMine: async () => sent.map(([pseudo]) => pseudo),
    async report(pseudo, reason) {
      if (outcome === "done") sent.push([pseudo, reason]);
      return outcome;
    },
  };
  return { reports, sent };
}

describe("reportPseudo (#2388)", () => {
  it("sends the pseudo and the reason, and finds the report again", async () => {
    // given a pseudo that passes for the team
    const { reports, sent } = fakeReports();
    // when a player reports it
    await reportPseudo({ reports }).execute({ pseudo: "Équipe_Test", reason: "impersonation" });
    // then the team gets it, and the player's card says so
    expect(sent).toEqual([["Équipe_Test", "impersonation"]]);
    expect(await listMyPseudoReports({ reports }).execute()).toEqual(["Équipe_Test"]);
  });

  it("sends nothing with a reason out of the list", async () => {
    const { reports, sent } = fakeReports();
    await expect(
      reportPseudo({ reports }).execute({ pseudo: "Équipe_Test", reason: "Je le déteste" }),
    ).rejects.toEqual(new UseCaseError("REPORT_REASON_INVALID"));
    expect(sent).toEqual([]);
  });

  it.each([
    ["unknown", "PSEUDO_UNKNOWN"],
    ["too_many", "REPORT_LIMIT"],
  ] as const)("tells the player when the report is refused (%s)", async (outcome, code) => {
    const { reports } = fakeReports(outcome);
    await expect(
      reportPseudo({ reports }).execute({ pseudo: "Équipe_Test", reason: "offensive" }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});
