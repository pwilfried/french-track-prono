import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "..");

/** The bibs left on the players' screens (#2585): a rank, points or a round, never a player. */
const KEPT: Record<string, string> = {
  "app/classement/page.tsx": "my rank",
  "app/manager/express/[id]/evening-ranking.tsx": "a rank of the evening",
  "components/leaderboard/my-place-card.tsx": "my rank",
  "components/leagues/league-card.tsx": "my rank in the league",
  "components/manager/manager-league-card.tsx": "my rank in the Manager league",
  "components/band/band-points.tsx": "the points of a family",
  "components/home/manager-todo.tsx": "the round to play",
};

const screens = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .map((file) => relative(SRC, join(SRC, file)).replaceAll("\\", "/"))
  .filter((file) => file.endsWith(".tsx") && !file.endsWith(".stories.tsx"))
  // The back-office keeps the bib: shorter to read.
  .filter((file) => !file.startsWith("app/admin/") && !file.startsWith("components/admin/"));

describe("the bib on the players' screens", () => {
  it("is drawn for ranks, points and rounds only: a player has a head", () => {
    const withBib = screens.filter((file) => /<Bib\b/.test(readFileSync(join(SRC, file), "utf8")));
    expect(withBib.sort()).toEqual(Object.keys(KEPT).sort());
  });
});
