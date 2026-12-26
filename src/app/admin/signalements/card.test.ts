import { describe, expect, it } from "vitest";

import type { QueuedReport } from "@/application/report-queue";

import { reportCard } from "./card";

const NOW = new Date("2026-12-26T12:00:00Z");
const author: QueuedReport["author"] = {
  id: "p1",
  pseudo: "Kiko",
  joinedAt: "2026-11-02T10:00:00Z",
  isAdmin: false,
  suspended: false,
  provisional: false,
  warnings: 0,
  suspensions: 0,
  lastSanctionAt: null,
};
const base = { id: "x1", players: 2, lastAt: "2026-12-25T21:14:00Z", author };

describe("the card of a report", () => {
  it("says what is reported, by how many players, where and when", () => {
    const card = reportCard(
      { ...base, kind: "message", code: "rematch", league: "Les Foulées", moment: "streak" },
      NOW,
    );
    expect(card).toMatchObject({
      title: "Message signalé par 2 joueurs",
      what: "« Revanche ? »",
      history: "Jamais sanctionné. Inscrit le 2 nov. 2026.",
      decisions: ["warn", "suspend", "dismiss"],
    });
    expect(card.where).toMatch(/^Fil de la ligue « Les Foulées », sous « .+ », hier à 22:14$/);
  });

  it("tells the history of a repeat offender, and proposes the suspension", () => {
    const card = reportCard(
      {
        ...base,
        kind: "league",
        league: "Ligue douteuse",
        author: { ...author, warnings: 2, suspensions: 1, lastSanctionAt: "2026-12-03T10:00:00Z" },
      },
      NOW,
    );
    expect(card.what).toBe("« Ligue douteuse »");
    expect(card.history).toBe("2 avertissements, 1 suspension, dernière sanction le 3 déc. 2026.");
    expect(card.decisions[0]).toBe("suspend");
  });

  it("says that the author is suspended already, or an admin", () => {
    const league = { ...base, kind: "league" as const, league: "Ligue" };
    const suspended = { suspended: true, suspensions: 1, lastSanctionAt: "2026-12-20T10:00:00Z" };
    expect(reportCard({ ...league, author: { ...author, ...suspended } }, NOW).history).toBe(
      "1 suspension, dernière sanction le 20 déc. 2026. Suspendu en ce moment.",
    );
    expect(reportCard({ ...league, author: { ...author, isAdmin: true } }, NOW)).toMatchObject({
      history: "Admin : jamais sanctionné.",
      reason: null,
    });
  });

  it("gives the reason of the players for a pseudo, and records one that fits", () => {
    expect(reportCard({ ...base, kind: "pseudo", code: "advertising" }, NOW)).toMatchObject({
      what: "Kiko",
      where: "Publicité, hier à 22:14",
      reason: "Pseudo publicitaire",
    });
  });

  it("leaves the pseudo the team gave, and says so", () => {
    expect(
      reportCard(
        {
          ...base,
          kind: "pseudo",
          code: "offensive",
          author: {
            ...author,
            provisional: true,
            warnings: 1,
            lastSanctionAt: "2026-12-20T10:00:00Z",
          },
        },
        NOW,
      ),
    ).toMatchObject({
      history: "1 avertissement, dernière sanction le 20 déc. 2026. Pseudo donné par l'équipe.",
      decisions: ["dismiss"],
      reason: null,
    });
  });
});
