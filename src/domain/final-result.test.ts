import { describe, expect, it } from "vitest";

import { consensus } from "./consensus";
import {
  DISTRIBUTION_MIN,
  eventStanding,
  firstPlaceFavourite,
  originalPick,
  placeFavourites,
} from "./final-result";

const official = [
  { athleteId: "a", rank: 1 },
  { athleteId: "b", rank: 2 },
  { athleteId: "c", rank: 3 },
];
const podium = (first: string, second: string, third: string) => ({ first, second, third });

describe("eventStanding", () => {
  const lines = [
    { userId: "u1", pseudo: "Zoé", points: 30 },
    { userId: "me", pseudo: "Moi", points: 15 },
    { userId: "u2", pseudo: "Alex", points: 12 },
  ];

  it("tells my place among the predictions and the best one", () => {
    expect(eventStanding(lines, "me")).toEqual({
      rank: 2,
      points: 15,
      count: 3,
      best: { pseudo: "Zoé", points: 30 },
      mineBest: false,
    });
  });

  it("tells when I have the best prediction", () => {
    expect(eventStanding(lines, "u1")).toMatchObject({ rank: 1, mineBest: true });
  });

  it("shares the first place on a tie: I have the best prediction too", () => {
    const tied = [...lines, { userId: "u3", pseudo: "Aaron", points: 30 }];
    expect(eventStanding(tied, "u1")).toMatchObject({ rank: 1, count: 4, mineBest: true });
  });

  it("is null when I have no prediction there", () => {
    expect(eventStanding(lines, "someone")).toBeNull();
  });

  it("does not depend on the order the lines arrive in", () => {
    expect(eventStanding([...lines].reverse(), "me")).toEqual(eventStanding(lines, "me"));
  });
});

describe("firstPlaceFavourite", () => {
  it("names the athlete most put first and whether they won", () => {
    const c = consensus(
      [
        { podium: podium("a", "b", "c"), mine: false },
        { podium: podium("a", "c", "b"), mine: true },
        { podium: podium("b", "a", "c"), mine: false },
        { podium: podium("c", "a", "b"), mine: false },
      ],
      official,
    );
    expect(firstPlaceFavourite(c, official)).toEqual({
      athleteId: "a",
      count: 2,
      total: 4,
      right: true,
    });
  });

  it("is null when the first place is shared: no favourite", () => {
    const c = consensus([
      { podium: podium("a", "b", "c"), mine: false },
      { podium: podium("b", "a", "c"), mine: false },
    ]);
    expect(firstPlaceFavourite(c, official)).toBeNull();
  });

  it("is null without any prediction", () => {
    expect(firstPlaceFavourite(consensus([]), official)).toBeNull();
  });
});

describe("placeFavourites", () => {
  it("gives the favourite of each place, its share and whether it finished there", () => {
    const c = consensus([
      { podium: podium("a", "b", "c"), mine: false },
      { podium: podium("b", "a", "c"), mine: false },
      { podium: podium("a", "c", "d"), mine: false },
    ]);
    expect(placeFavourites(c, official)).toEqual([
      { place: 1, athleteId: "a", percent: 67, right: true },
      { place: 2, athleteId: "a", percent: 34, right: false },
      { place: 3, athleteId: "c", percent: 67, right: true },
    ]);
  });
});

describe("originalPick", () => {
  it("tells I am alone on my boldest pick", () => {
    const c = consensus([
      { podium: podium("c", "b", "a"), mine: true },
      { podium: podium("a", "b", "c"), mine: false },
      { podium: podium("a", "b", "c"), mine: false },
    ]);
    expect(originalPick(c)).toEqual({ athleteId: "c", place: 1, alone: true, percent: 33 });
  });

  it("tells the share who made the same pick when I am not alone", () => {
    const c = consensus([
      { podium: podium("a", "b", "c"), mine: true },
      { podium: podium("a", "b", "c"), mine: false },
    ]);
    expect(originalPick(c)).toEqual({ athleteId: "a", place: 1, alone: false, percent: 100 });
  });

  it("is null without my prediction", () => {
    expect(originalPick(consensus([{ podium: podium("a", "b", "c"), mine: false }]))).toBeNull();
  });
});

it("shows the spread of the points from 20 predictions", () => {
  expect(DISTRIBUTION_MIN).toBe(20);
});
