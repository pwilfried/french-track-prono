import { describe, expect, it } from "vitest";

import { eveningChainHref, eveningChainNext, myPredictionsHref } from "./href";

describe("the links of « Mes pronos »", () => {
  it("opens the first final of the evening, carrying the others", () => {
    expect(eveningChainHref(["a", "b", "c"])).toBe("/epreuves/a?soiree=a%2Cb%2Cc");
  });

  it("leads a save to the next final of the evening, then back to « À jouer »", () => {
    expect(eveningChainNext("a,b,c", "a")).toEqual({
      href: "/epreuves/b?soiree=a%2Cb%2Cc",
      last: false,
    });
    expect(eveningChainNext("a,b,c", "c")).toEqual({
      href: myPredictionsHref("todo"),
      last: true,
    });
  });

  it("has no chain for a final outside it or without one", () => {
    expect(eveningChainNext("a,b", "z")).toBeUndefined();
    expect(eveningChainNext(undefined, "a")).toBeUndefined();
  });

  it("names « À jouer » in the URL", () => {
    expect(myPredictionsHref("todo")).toBe("/mes-pronos?puce=a-jouer");
  });
});
