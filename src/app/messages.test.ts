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
  const { short, nobody } = messages.team;

  it("says how many athletes the team has and which one was missing", () => {
    expect(short(11, 12, [nobody.F.throws])).toBe(
      "Ton équipe compte 11 athlètes au lieu de 12 : il ne restait plus aucune lanceuse libre à la fin du mercato. Tu joues quand même.",
    );
  });

  it("joins several missing families with « ni »", () => {
    expect(short(1, 3, [nobody.F.sprint, nobody.M.distance, nobody.all.throws])).toBe(
      "Ton équipe compte 1 athlète au lieu de 3 : il ne restait plus aucune sprinteuse libre, aucun coureur de demi-fond ou de fond libre ni assez de lanceurs libres à la fin du mercato. Tu joues quand même.",
    );
  });

  it("gives no reason when every quota is reached", () => {
    expect(short(10, 12, [])).toBe(
      "Ton équipe compte 10 athlètes au lieu de 12. Tu joues quand même.",
    );
  });
});

describe("league period text", () => {
  const { period, competitionCount, nextCompetition, liveCompetition } = messages.leagues;

  it.each([
    ["2027-06", "2027-06", "juin 2027"],
    ["2027-03", "2027-09", "mars → sept. 2027"],
    ["2026-12", "2027-04", "déc. 2026 → avr. 2027"],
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
    expect(messages.ranking.place.lead(7)).toBe("😎 7\u00a0pts d'avance");
    expect(messages.playerHome.league.gap(1, "Ana")).toBe("À 1 point de Ana");
    expect(messages.managerPoints.athletePoints(5)).toBe("5\u00a0pts");
  });

  it("says tied instead of a zero-point gap on the home league card", () => {
    expect(messages.playerHome.league.gap(0, "Ana")).toBe("À égalité de points avec Ana");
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
  const season = messages.ranking.scope.season;

  it("writes one year when the season is within a year", () => {
    expect(season({ from: 2026, to: 2026 })).toBe("Toute la saison 2026");
  });

  it("writes both years when the season spans two years", () => {
    expect(season({ from: 2026, to: 2027 })).toBe("Toute la saison 2026-27");
  });

  it("writes the season alone without competition", () => {
    expect(season(null)).toBe("Toute la saison");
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
