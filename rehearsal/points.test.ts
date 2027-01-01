import { describe, expect, it } from "vitest";

import { jokerPoints } from "@/domain/league-jokers";
import { OTHER_ATHLETE } from "@/domain/podium-draft";
import { DEFAULT_RULES, flairContext, scorePrediction } from "@/domain/scoring";

import { createDraw } from "./draw";
import {
  OTHER,
  PUBLISHED,
  scoreFinal,
  scoreOf,
  totals,
  type Final,
  type Joker,
  type Prediction,
} from "./points";

type Podium = [string, string, string];
const podium = (text: string): Podium => text.split(" ") as Podium;

/** One player, « me »; `crowd` other players who all chose « Z » as winner. */
function final(
  result: string,
  prediction: string,
  {
    crowd = 0,
    joker,
    jokerFor,
    ...rest
  }: Partial<Final> & {
    crowd?: number;
    joker?: Joker;
    jokerFor?: string;
  } = {},
): Final {
  const others = Array.from({ length: crowd }, (_, i) => [`p${i}`, { podium: podium("Z Y X") }]);
  return {
    name: "100 m",
    result: result
      .split(" ")
      .map((line) => line.split("="))
      .map(([athlete, place, mark]) => ({ athlete: athlete!, place: Number(place), mark })),
    predictions: {
      me: { podium: podium(prediction), joker, jokerFor },
      ...Object.fromEntries(others),
    },
    ...rest,
  };
}
const general = (f: Final) => scoreOf(f, "me").general;
const league = (f: Final) => scoreOf(f, "me").league;
const ABCD = "A=1 B=2 C=3 D=4";
const withOdds = {
  odds: { A: 2, B: 3, C: 1.5, [OTHER]: 8 },
  tolerance: 0.05,
};
const ODDS_RESULT = "A=1=10.79 B=2=10.87 X=3=10.9 C=4=10.95";

// The published examples: docs/architecture.md, « Cas de test du cœur ».
describe("the published examples, worked out apart from the app", () => {
  it.each([
    ["S1", ABCD, "A B C", 12],
    ["S2", ABCD, "A E F", 3],
    ["S3", ABCD, "A C B", 5],
    ["S4", ABCD, "B C A", 3],
    ["S5", ABCD, "E F G", 0],
    ["S11", "A=1 B=2 C=3 D=3", "A B C", 12],
    ["S11", "A=1 B=2 C=3 D=3", "A B D", 12],
    ["S23", "A=1", "A B C", 3],
    ["S23", "A=1", "B C A", 1],
    ["S24", "A=1 B=2", "A B C", 6],
    ["S24", "A=1 B=2", "A C B", 4],
    ["S24", "A=1 B=2", "B A C", 2],
    ["S25", "A=1 B=1", "A B C", 4],
    ["S25", "A=1 B=1", "B C A", 4],
  ])("%s: %s, %s earns %i", (_, result, prediction, points) => {
    expect(general(final(result, prediction))).toBe(points);
  });

  it("gives the flair from 10 predictions, strictly under 15 %", () => {
    expect(general(final(ABCD, "A E F", { crowd: 19 }))).toBe(5); // S7
    expect(general(final(ABCD, "A E F", { crowd: 8 }))).toBe(3); // S8
    expect(general(final(ABCD, "A B C", { crowd: 19 }))).toBe(14); // S10
    const three = final(ABCD, "A E F", { crowd: 17 });
    three.predictions.b = { podium: podium("A E F") };
    three.predictions.c = { podium: podium("A E F") };
    expect(general(three)).toBe(3); // S9: 3 of 20 is exactly 15 %
  });

  it("refuses a final without a result", () => {
    expect(() => scoreOf({ ...final(ABCD, "A B C"), result: [] }, "me")).toThrow(/no result/); // S13
  });

  it("counts the odds and « autre athlète »", () => {
    expect(general(final(ODDS_RESULT, "A B C", withOdds))).toBe(21); // S14
    expect(general(final(ODDS_RESULT, `C A ${OTHER}`, withOdds))).toBe(32); // S15
    expect(general(final(ODDS_RESULT, "B C A", { odds: { A: 1.8 } }))).toBe(4); // S16
  });

  it("counts the marks, in the tolerance or in its double", () => {
    const f = final(ODDS_RESULT, "A B C", withOdds);
    f.predictions.me!.marks = ["10.81", "10.95", null];
    expect(general(f)).toBe(28); // S17
    f.predictions.me = { podium: podium("A B C"), marks: ["10.81"], joker: "double" };
    expect(scoreOf(f, "me")).toMatchObject({ general: 26, league: 52 }); // S18
  });

  it("gives nothing for the right mark of an athlete off the podium (#2987)", () => {
    const f = final(ODDS_RESULT, "A B C", withOdds);
    f.predictions.me!.marks = [null, null, "10.95"];
    expect(general(f)).toBe(21);
  });

  it.each<[string, string, string, Joker, number]>([
    ["J1", ABCD, "A B C", "double", 24],
    ["J2", ABCD, "A B C", "tout ou rien", 36],
    ["J2", ABCD, "A C B", "tout ou rien", 0],
    ["J3", ABCD, "A C B", "filet", 9],
    ["J3", ABCD, "B C A", "filet", 9],
    ["J3", ABCD, "A B C", "filet", 12],
    ["J6", ABCD, "A C B", "espion", 5],
    ["J23", "A=1 B=2", "A B C", "double", 12],
    ["J23", "A=1 B=2", "A B C", "tout ou rien", 0],
    ["J23", "A=1 B=2", "A B C", "outsider", 6],
    ["J23", "A=1 B=2", "A C B", "filet", 6],
  ])("%s: %s, %s with %s", (_, result, prediction, joker, points) => {
    expect(league(final(result, prediction, { joker }))).toBe(points);
  });

  it("counts Filet, Outsider and Cocorico with the odds and the French athletes", () => {
    const other = `C A ${OTHER}`;
    expect(league(final(ODDS_RESULT, other, { ...withOdds, joker: "filet" }))).toBe(36); // J4
    expect(league(final(ODDS_RESULT, other, { ...withOdds, joker: "outsider" }))).toBe(56); // J5
    expect(league(final(ODDS_RESULT, "A B C", { ...withOdds, joker: "outsider" }))).toBe(21); // J5
    expect(league(final(ABCD, "A C B", { joker: "cocorico" }))).toBe(5); // J17
    expect(league(final(ABCD, "A C B", { joker: "cocorico", french: ["A"] }))).toBe(8); // J17
    expect(league(final(ABCD, "A B D", { joker: "cocorico", french: ["A", "B"] }))).toBe(12); // J17
  });

  it("follows the values the rehearsal sets in the back-office", () => {
    const set = (prediction: string, joker: Joker, rules: Partial<typeof PUBLISHED>) =>
      scoreOf(final(ABCD, prediction, { joker, french: ["A"] }), "me", { ...PUBLISHED, ...rules });
    expect(set("A C B", "double", { double: 2.5 }).league).toBe(13); // J19
    expect(set("A B C", "tout ou rien", { allOrNothing: 3.5 }).league).toBe(42); // J19
    expect(set("A C B", "cocorico", { cocorico: 1.5 }).league).toBe(7); // J20
  });

  it("adds the Chrono on the edge of its margin, and never takes anything", () => {
    const result = "A=1=9.85 B=2=9.9 C=3=9.95";
    const chrono = (mark: string) =>
      league(final(result, "E F G", { joker: "chrono", jokerFor: mark, chronoMargin: 0.1 }));
    expect([chrono("9.80"), chrono("9.95"), chrono("9.96")]).toEqual([15, 15, 0]); // J13, J14
  });

  it("applies the Sabotages, then the Miroirs, in the league only", () => {
    const play = (jokers: Record<string, [Joker, string?]>) => {
      const f = final(ODDS_RESULT, "A B C", withOdds); // 21 points
      for (const [player, [joker, jokerFor]] of Object.entries(jokers)) {
        f.predictions[player] = {
          podium: player === "me" ? podium("A B C") : podium("E F G"),
          joker,
          jokerFor,
        };
      }
      return scoreFinal({ ...f, leagueLeader: "me" });
    };
    expect(play({ m: ["miroir"] }).m!.league).toBe(26); // J10
    const both = play({ m: ["miroir"], s: ["sabotage", "me"], t: ["sabotage", "me"] });
    expect(both.me).toMatchObject({ general: 21, league: 11 }); // J8: only once
    expect(both.m!.league).toBe(16); // J11
    expect(play({ me: ["double"], m: ["miroir"] }).m!.league).toBe(47); // J11
    expect(play({ me: ["sabotage", "me"] }).me!.league).toBe(21); // J9
  });

  it("adds up an evening", () => {
    const evening = [final(ABCD, "A B C", { joker: "double" }), final(ABCD, "A C B")];
    expect(totals(evening)).toEqual([{ player: "me", general: 17, league: 29 }]);
  });
});

it("agrees with the app on 5 000 invented finals, joker by joker", () => {
  const draw = createDraw(2928);
  const names = [..."ABCDEFG"];
  const shuffled = (list: string[]) =>
    list
      .map((name) => [draw.next(), name] as const)
      .sort(([a], [b]) => a - b)
      .map(([, name]) => name);
  const lineJokers = {
    double: "double",
    "tout ou rien": "all_or_nothing",
    filet: "safety_net",
    espion: "spy",
    outsider: "outsider",
    cocorico: "cocorico",
  } as const;

  for (let round = 0; round < 5000; round++) {
    let place = 0;
    const result = shuffled(names)
      .slice(0, draw.int(1, 7))
      .map((athlete, i) => {
        if (i === 0 || draw.next() > 0.15) place = i + 1; // else tied with the one before
        return { athlete, place, mark: `10.${draw.int(10, 40)}` };
      });
    const offered = draw.next() < 0.7 ? shuffled(names).slice(0, draw.int(1, 5)) : null;
    const odds =
      offered && Object.fromEntries([...offered, OTHER].map((n) => [n, draw.int(11, 90) / 10]));
    const choices = offered
      ? [...offered, OTHER, ...names.filter((n) => !offered.includes(n))]
      : names;
    const picks = () => shuffled(choices.slice(0, Math.max(3, (offered?.length ?? 6) + 1)));
    const predictions: Final["predictions"] = Object.fromEntries(
      Array.from({ length: draw.int(1, 25) }, (_, i) => [
        i === 0 ? "me" : `p${i}`,
        {
          podium: picks().slice(0, 3) as Podium,
          marks: [0, 1, 2].map(() => (draw.next() < 0.5 ? `10.${draw.int(10, 40)}` : null)),
        },
      ]),
    );
    const french = shuffled(names).slice(0, 3);
    const f: Final = {
      name: `final ${round}`,
      result,
      ...(odds && { odds }),
      tolerance: 0.05,
      french,
      predictions,
    };

    const inApp = (name: string) => (name === OTHER ? OTHER_ATHLETE : name);
    const toApp = ({ podium: p, marks }: Prediction) => ({
      first: inApp(p[0]),
      second: inApp(p[1]),
      third: inApp(p[2]),
      marks: {
        first: marks?.[0] ? Number(marks[0]) : null,
        second: marks?.[1] ? Number(marks[1]) : null,
        third: marks?.[2] ? Number(marks[2]) : null,
      },
    });
    const app = [
      toApp(predictions.me!),
      // What a results sheet keeps for the predictions: its podium.
      result
        .filter((l) => l.place <= 3)
        .map((l) => ({ athleteId: l.athlete, rank: l.place, markValue: Number(l.mark) })),
      DEFAULT_RULES,
      flairContext(Object.values(predictions).map(toApp)),
      {
        odds: odds && {
          proposed: offered!.map((athleteId) => ({ athleteId, odds: odds[athleteId]! })),
          other: odds[OTHER]!,
        },
        tolerance: 0.05,
      },
    ] as const;

    expect(general(f), JSON.stringify(f)).toBe(scorePrediction(...app).points);
    const points = jokerPoints(...app, new Set(french));
    for (const [joker, code] of Object.entries(lineJokers)) {
      predictions.me!.joker = joker as Joker;
      expect(league(f), `${joker} ${JSON.stringify(f)}`).toBe(points[code]);
    }
  }
});
