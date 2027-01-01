import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { splitDuration } from "@/domain/countdown";

import { messages } from "./messages.fr";

const format = (seconds: number) => messages.countdown.duration(splitDuration(seconds));

describe("countdown duration text", () => {
  it.each([
    [2 * 86400 + 4 * 3600, "2 j 4 h"],
    [86400, "1 j"],
    [3 * 3600 + 5 * 60, "3 h 5 min"],
    [3600, "1 h"],
    [42 * 60 + 30, "42 min"],
    [4 * 60 + 12, "4 min 12 s"],
    [5 * 60, "5 min"],
    [38, "38 s"],
  ])("writes %i seconds as %s", (seconds, text) => {
    expect(format(seconds)).toBe(text);
  });
});

describe("incomplete Manager team text", () => {
  const { short, nonCompliant } = messages.team;

  it("says how many athletes the team has", () => {
    expect(short(1, 3)).toBe("Ton équipe compte 1 athlète au lieu de 3.");
  });

  it("says which athlete the team misses", () => {
    expect(nonCompliant.why([nonCompliant.lacks.F.throws])).toBe(
      "Il te manque une lanceuse : il n'en restait plus de libre à la fin du mercato.",
    );
  });

  it("joins several gaps with « et »", () => {
    const { lacks } = nonCompliant;
    expect(nonCompliant.why([lacks.F.sprint, lacks.M.distance, lacks.all.throws])).toBe(
      "Il te manque une sprinteuse, un coureur de demi-fond ou de fond et des lanceurs : il n'en restait plus de libre à la fin du mercato.",
    );
  });
});

describe("podium gap text", () => {
  it("names an athlete who left without a known reason (#3170)", () => {
    expect(messages.podiumGap([{ name: "Ana Test" }], "M")).toBe(
      "Ana Test n'est plus dans la liste, remplace-le.",
    );
  });
});

describe("league period text", () => {
  const { period, competitionCount, nextCompetition, liveCompetition } = messages.leagues;

  it.each([
    ["2027-06", "2027-06", "en juin 2027"],
    ["2027-03", "2027-09", "de mars à sept. 2027"],
    ["2026-12", "2027-04", "de déc. 2026 à avr. 2027"],
  ])("writes the months from %s to %s as %s", (start, end, text) => {
    expect(period(start, end)).toBe(text);
  });

  it("counts the competitions and names the next one with its day", () => {
    expect(competitionCount(1)).toBe("1 compétition");
    expect(competitionCount(12)).toBe("12 compétitions");
    expect(nextCompetition("Meeting de Testville", "2027-06-12")).toBe(
      "Prochaine : Meeting de Testville, 12 juin",
    );
    expect(liveCompetition("Meeting de Testville")).toBe("En cours : Meeting de Testville");
  });
});

describe("points text (#706)", () => {
  const { pts, gain, points } = messages.format;

  it.each([
    // The short unit is joined by a no-break space, so it never wraps (#939).
    [0, "0\u00a0pt", "0 point", "0\u00a0pt"],
    [1, "1\u00a0pt", "1 point", "+1\u00a0pt"],
    [12, "12\u00a0pts", "12 points", "+12\u00a0pts"],
  ])("writes %i points as %s, %s in a sentence and %s when won", (n, short, word, won) => {
    expect(pts(n)).toBe(short);
    expect(points(n)).toBe(word);
    expect(gain(n)).toBe(won);
  });

  it("writes every points label with the same unit", () => {
    expect(messages.points.line(1)).toBe("+1\u00a0pt");
    expect(messages.ranking.place.lead(7)).toBe("7\u00a0pts d'avance");
    expect(messages.playerHome.friends.of(7, 1)).toBe("sur 7, 1\u00a0pt");
    expect(messages.managerPoints.athletePoints(5)).toBe("5\u00a0pts");
  });

  it("tells who passed the player and the points to take back, or a tie", () => {
    const { passed } = messages.playerHome.friends.news;
    expect(passed("Ana", 0, 5, "yesterday")).toBe(
      "Ana t'a doublé hier soir. Il te reste 5\u00a0pts à reprendre.",
    );
    expect(passed("Ana", 2, 0, "tonight")).toBe(
      "Ana et 2 autres t'ont doublé ce soir. Tu es à égalité de points avec le joueur devant toi.",
    );
  });
});

describe("competition date range text", () => {
  const { dates } = messages.competition;

  it.each([
    ["2026-09-11", "2026-09-11", "11 sept. 2026"],
    ["2026-09-11", "2026-09-13", "11–13 sept. 2026"],
    ["2026-09-30", "2026-10-02", "30 sept. – 2 oct. 2026"],
    ["2026-12-28", "2027-01-03", "28 déc. 2026 – 3 janv. 2027"],
  ])("writes the days from %s to %s as %s", (from, to, text) => {
    expect(dates(from, to)).toBe(text);
  });
});

describe("odds rule example (#936)", () => {
  it("shows the exact product before the rounded points", () => {
    expect(messages.rules.oddsExample("2,50", 3, 7.5, 8)).toBe(
      "Exemple : une athlète à 2,50 à la bonne place rapporte 2,50 × 3 = 7,5, arrondi à 8 points en plus.",
    );
  });

  it("gives the points alone when the product is whole", () => {
    expect(messages.rules.oddsExample("2,00", 3, 6, 6)).toBe(
      "Exemple : une athlète à 2,00 à la bonne place rapporte 2,00 × 3 = 6 points en plus.",
    );
  });
});

describe("competition programme text (#936)", () => {
  it.each([
    [0, "programme à venir"],
    [1, "1 épreuve"],
    [12, "12 épreuves"],
  ])("writes %i finals as %s", (finals, text) => {
    expect(messages.start.program(finals)).toBe(text);
  });
});

describe("season label of the general ranking", () => {
  it("writes the season by its two years (#1225)", () => {
    expect(messages.ranking.scope.season("2026-27")).toBe("Toute la saison 2026-27");
  });
});

describe("the round waiting text (#1168)", () => {
  const { roundDone, gap } = messages.catalogue;

  it.each([
    [[], "Tour terminé."],
    [["Gazelle"], "Tour terminé. En attente de Gazelle."],
    [["Gazelle", "Fusée"], "Tour terminé. En attente de Gazelle et Fusée."],
    [["Gazelle", "Fusée", "Comète"], "Tour terminé. En attente de Gazelle, Fusée et Comète."],
    [
      ["Gazelle", "Fusée", "Comète", "Éclair"],
      "Tour terminé. En attente de Gazelle, Fusée et 2 autres.",
    ],
    [["Éclair"], "Tour terminé. En attente d'Éclair."],
  ])("names who the league waits for: %j", (waiting, text) => {
    expect(roundDone(waiting)).toBe(text);
  });

  it.each([
    [1, [{ sex: "M" as const, missing: 1 }], "1 H manquant"],
    [
      2,
      [
        { sex: "F" as const, missing: 1 },
        { sex: "M" as const, missing: 1 },
      ],
      "1 F et 1 H manquants",
    ],
    [3, [{ sex: "F" as const, missing: 1 }], "3 manquants dont 1 F"],
    [2, [], "2 manquants"],
  ])("says what a family lacks: %i athletes", (missing, sexes, text) => {
    expect(gap.missing(missing, sexes)).toBe(text);
  });
});

describe("league names summary", () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `Ligue ${i + 1}`);

  it.each([
    [0, ""],
    [1, "Ligue 1"],
    [2, "Ligue 1, Ligue 2"],
    [3, "Ligue 1, Ligue 2 et 1 autre"],
    [30, "Ligue 1, Ligue 2 et 28 autres"],
  ])("caps %i leagues to two names and a count", (n, text) => {
    expect(messages.competitions.countsIn(names(n))).toBe(`Compte dans ${text}.`);
    expect(messages.myPredictions.toDo.forLeagues(names(n))).toBe(`Pour tes ligues : ${text}`);
  });
});

describe("the durations of the mercato rounds (#2509)", () => {
  it("tells one duration when every round lasts as long", () => {
    expect(messages.manager.roundsAuto(24, 24)).toBe("Automatique, règles French Track (24 h)");
    expect(messages.managerRules.blockSummary.mercato(24, 24)).toBe("Tours de 24 h");
  });

  it("tells both durations when the next rounds last another time", () => {
    expect(messages.manager.roundsAuto(48, 24)).toBe(
      "Automatique, règles French Track (1er tour 48 h, puis 24 h)",
    );
    expect(messages.managerRules.blockSummary.mercato(48, 24)).toBe("1er tour 48 h, puis 24 h");
  });

  it("tells how many first rounds a league created before #2509 kept (#2627)", () => {
    expect(messages.manager.roundsAuto(48, 24, 2)).toBe(
      "Automatique, règles French Track (2 premiers tours 48 h, puis 24 h)",
    );
  });
});

describe("sign-in code note (#2593)", () => {
  it("tells the lifetime Supabase gives the code", () => {
    const config = readFileSync("supabase/config.toml", "utf8");
    const seconds = Number(/^otp_expiry = (\d+)$/m.exec(config)?.[1]);

    expect(messages.signIn.codeNote).toContain(
      `Le code expire au bout de ${seconds / 60} minutes.`,
    );
  });
});

// #2987: a mark guessed for the 7th earned nothing, and no text said so.
describe("texts about the guessed marks", () => {
  const onPodium = /si l'athlète finit sur le podium/;

  it("say that a mark only counts for an athlete on the podium", () => {
    expect(messages.rules.marks(5, 2)).toMatch(onPodium);
    expect(messages.rules.marks(5, 0)).toMatch(onPodium);
    expect(messages.rules.marks(0, 2)).toMatch(onPodium);
    expect(messages.picker.marksHint("±0,05 s")).toMatch(onPodium);
    expect(messages.disciplines.rules.toleranceHint).toMatch(onPodium);
    const facts = messages.funFacts.game({
      exactSlot: 3,
      wrongPlace: 1,
      perfectPodium: 14,
      markExact: 5,
      double: null,
      allOrNothing: null,
    });
    expect(facts.find((fact) => fact.id === "game-mark")?.body).toMatch(onPodium);
  });
});

// #3192: the first result of a semi-final was called a « correction ».
describe("next start list warning", () => {
  it("does not speak of a correction, as it also follows a first result", () => {
    expect(messages.rounds.checkNextList).not.toMatch(/correction/i);
    expect(messages.rounds.checkNextList).toContain("ce résultat ne la change pas");
  });
});
