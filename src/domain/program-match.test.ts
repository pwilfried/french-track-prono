import { describe, expect, it } from "vitest";
import { disciplineKey, isNearName, matchProgram, wantedName } from "./program-match";
import type { PdfFinal } from "./program-pdf";
import { eventDiscipline } from "./race-history";

const final = (discipline: string, names: string[]): PdfFinal => ({
  discipline,
  gender: "M",
  time: "19:00",
  athletes: names.map((name) => ({ name, countryCode: "FRA" })),
  pacers: [],
  relay: /relay/i.test(discipline),
  sameCountryTeams: [],
});

const disciplines = [
  { id: "d1", name: "800 m" },
  { id: "d2", name: "Javelot" },
  { id: "d3", name: "Relais mixte 4x100 m" },
  { id: "d4", name: "Mile" },
  { id: "d5", name: "110 m haies" },
];
const athletes = [{ athleteId: "a1", name: "Jean Dupont", countryCode: "FRA" }];

describe("wantedName", () => {
  it.each(["Mile", "1 Mile", "One Mile", "1 MILE"])("reads « %s » as the mile", (title) => {
    expect(wantedName(final(title, []))).toBe("Mile");
  });

  it.each(["1  Mile", "1\u00a0Mile", "One  Mile", "1 \u2009Mile Men"])(
    "reads « %s » as the mile whatever the spaces (#2944)",
    (title) => {
      expect(wantedName(final(title, []))).toBe("Mile");
    },
  );

  it.each([
    "1 Mile Walk",
    "Mile Walk",
    "1 Mile Race Walk",
    "Mile marche",
    "5000m Race Walk",
    "10,000m Walk",
    "3000 m marche",
  ])("never reads the walk « %s » as the run (#2944)", (title) => {
    expect(wantedName(final(title, []))).toBe(title);
    expect(eventDiscipline(title)).toBeNull();
  });

  it.each([
    "4x100m Relay U18",
    "100m U20",
    "U23 100m",
    "100m U-18",
    "100m U 16",
    "100m U18W",
    "Shot Put U20 F",
    "100m Under 20",
    "100m Under-18",
    "1 Mile Junior",
    "800m Juniors",
    "800m Cadets",
    "800m Cadettes",
    "Javelin Espoirs",
    "100m Minimes",
    "100m Benjamines",
    "100m Youth",
    "100m Boys",
    "100m Girls",
    "100 m jeunes",
    "100 m moins de 20 ans",
  ])("leaves the youth event « %s » unknown (#2982)", (title) => {
    expect(wantedName({ ...final(title, []), relay: /relay/i.test(title) })).toBe(title);
  });

  it.each(["2 Miles", "Two Mile", "11 Mile", "1.5 Mile", "1/2 Mile", "Half Mile", "1 Mile Relay"])(
    "never reads « %s » as the mile (#2936)",
    (title) => {
      expect(wantedName({ ...final(title, []), relay: /relay/i.test(title) })).toBe(title);
    },
  );

  it.each([
    "1 Mile Wheelchair",
    "1500m Wheel-chair",
    "4x100m Universal Relay",
    "100m T12B",
    "100m T.54",
    "400m Handicap",
    "Shot Put Seated",
    // Replayed by the v0.76.2 break check (#2936).
    "One Mile T54",
    "1 mile fauteuil",
    "100m WHEEL-CHAIRS",
    "100m [T54A]",
    "100m T11/T12",
    "100m T53+54",
    "Shot Put F.41",
    "100m handi sport",
    "Universal 4x100m Relay",
    // Found by the same check, fixed later (#2944).
    "100m Handicapés",
    "100m Handicapées",
    "100m Handicaps",
    "100m Handisports",
    "100m Amputés",
    "100m Amputées",
    "100m Race-running",
    "100m Frame-running",
    "100m T. 54",
    "100m T - 54",
    "Shot Put F 41",
    "Shot Put F. 41",
    "Shot Put F 41 Women",
    "Shot Put F 41 Final",
    "Shot Put (F 41/42)",
    "100m Wheel–chair",
    "100m Wheel  chair",
    "100m Wheel\u00a0chair",
    "100m Visually Impaired",
    "100m Blind",
    "100m Malvoyants",
    "100m Non-voyants",
    "100m Déficients visuels",
    "100m Déficientes visuelles",
    "100m Sport adapté",
  ])("leaves the para event « %s » unknown", (title) => {
    expect(wantedName(final(title, []))).toBe(title);
    expect(eventDiscipline(title)).toBeNull();
  });

  it.each([
    ["60m Hurdles", "60 m haies"],
    ["100m F 20:15", "100 m"],
    ["100m F 20 : 15", "100 m"],
    ["100m F 20.15", "100 m"],
    ["Shot Put F", "Lancer du poids"],
    ["100m Parade Women", "100 m"],
    ["4x100m Relay", "Relais 4x100 m"],
    ["100m F.20:15", "100 m"],
    ["100m F 20h15", "100 m"],
    ["100m Universiade", "100 m"],
    ["Javelin F.60", "Javelot"],
  ])("still recognises the ordinary title « %s »", (title, name) => {
    expect(wantedName(final(title, []))).toBe(name);
  });
});

describe("the titles the v0.79 break check replayed (#3341)", () => {
  it.each(["10,000m", "10.000m", "10 000m", "10\u00a0000m", "10’000m", "10000m", "10,000 Meters"])(
    "reads « %s » as the 10 000 m",
    (title) => {
      expect(wantedName(final(title, []))).toBe("10 000 m");
      expect(eventDiscipline(title)).toBe("10 000 m");
    },
  );

  it.each([
    ["3,000m", "3000 m"],
    ["1 500m", "1500 m"],
    ["3,000m Steeplechase", "3000 m steeple"],
    ["3 000 steeple", "3000 m steeple"],
    ["Steeplechase", "3000 m steeple"],
    // The number of the event, printed before it, is not part of the distance.
    ["12 100m", "100 m"],
    ["Heptathlon", "Heptathlon"],
    ["Decathlon 2027 Men", "Décathlon"],
  ])("reads « %s » as %s", (title, name) => {
    expect(wantedName(final(title, []))).toBe(name);
    expect(eventDiscipline(title)).toBe(name);
  });

  it.each([
    "Pentathlon Shot Put",
    "Pentathlon High Jump",
    "60m Hurdles Pentathlon",
    "Pentathlon - 800m",
    "Heptathlon 60m",
    "Decathlon 100m",
    "Heptathlon 100mH",
    "Combined Events Long Jump",
    "Masters 800m",
    "800m Masters",
    "800m Vétérans",
    "800m W40",
    "2000m Steeplechase",
    "2000 Meters Steeplechase",
  ])("never reads « %s » as the ordinary event", (title) => {
    expect(wantedName(final(title, []))).toBe(title);
    expect(eventDiscipline(title)).toBeNull();
  });

  it("never reads a longer race as the 10 000 m", () => {
    expect(wantedName(final("20,000m", []))).toBe("20000 m");
  });

  it.each(["1 Mile Masters", "4x100m Relay Masters", "100m U.20", "100m U. 20", "1500m Girls"])(
    "leaves the age category « %s » unknown",
    (title) => {
      expect(wantedName({ ...final(title, []), relay: /relay/i.test(title) })).toBe(title);
    },
  );

  it("still gives an athlete of a youth race their discipline (the import of athletes)", () => {
    expect(eventDiscipline("100m U.20 Men")).toBe("100 m");
    expect(eventDiscipline("1500m Girls")).toBe("1500 m");
  });
});

describe("matchProgram", () => {
  it("writes 800m and 800 m the same way", () => {
    expect(disciplineKey("800m")).toBe(disciplineKey("800 m"));
  });

  it("matches a discipline written in English to the French name", () => {
    const [m] = matchProgram([final("Javelin Throw", [])], disciplines, athletes);
    expect(m!.discipline?.id).toBe("d2");
  });

  it("matches hurdles, a mixed relay and the mile, and never a para event", () => {
    const names = ["110m Hurdles", "4x100m Relay", "Mile", "400m Para"].map(
      (d) =>
        matchProgram(
          [{ ...final(d, []), gender: d.includes("Relay") ? "X" : "M" }],
          disciplines,
          athletes,
        )[0]!.discipline?.id ?? null,
    );
    expect(names).toEqual(["d5", "d3", "d4", null]);
  });

  it("flags an unknown discipline instead of guessing", () => {
    const catalogue = [...disciplines, { id: "d6", name: "1500 m" }];
    const [m] = matchProgram([final("1500m Wheelchair", [])], catalogue, athletes);
    expect(m!.discipline).toBeNull();
  });

  it("never links a youth relay to the ordinary one, nor to its teams (#2982)", () => {
    const [m] = matchProgram(
      [{ ...final("4x100m Relay U18", []), gender: "X" }],
      disciplines,
      athletes,
    );
    expect(m!.discipline).toBeNull();
  });

  it("recognises an unknown discipline once the admin added it as written", () => {
    const added = [
      ...disciplines,
      { id: "d6", name: "1500 m" },
      { id: "d7", name: "1500m Wheelchair" },
    ];
    const [m] = matchProgram([final("1500m Wheelchair", [])], added, athletes);
    expect(m!.discipline?.id).toBe("d7");
  });

  it("matches known athletes and marks the others as new", () => {
    const [m] = matchProgram(
      [final("800m", ["DUPONT Jean", "Zed Inconnu"])],
      disciplines,
      athletes,
    );
    expect(m!.athletes.map((l) => l.status)).toEqual(["matched", "new"]);
  });
});

describe("the lines of a final (#2921)", () => {
  const time = { unit: "time", lowerIsBetter: true, markRange: { min: 9, max: 14 } } as const;
  const points = {
    unit: "points",
    lowerIsBetter: false,
    markRange: { min: 6000, max: 9400 },
  } as const;
  const marks = (
    personalBest?: string,
    seasonBest?: string,
    rules: typeof time | typeof points = time,
  ) => {
    const printed = { name: "NOUVEAU Zed", countryCode: "FRA", personalBest, seasonBest };
    const [m] = matchProgram(
      [{ ...final("800m", []), athletes: [printed] }],
      [{ id: "d1", name: "800 m", marks: rules }],
      athletes,
    );
    const { row } = m!.athletes[0]!;
    return [row.personalBest, row.seasonBest];
  };

  it("writes the names « First Last », as the catalogue", () => {
    const [m] = matchProgram([final("800m", ["NOUVEAU Zed"])], disciplines, athletes);
    expect(m!.athletes[0]!.row.name).toBe("Zed Nouveau");
  });

  it("keeps the PB and SB, written like the marks of the catalogue", () => {
    expect(marks("10,4", "10.72")).toEqual(["10.40", "10.72"]);
    expect(marks("8125", "8050", points)).toEqual(["8125", "8050"]);
    expect(marks(undefined, "10.72")).toEqual([null, "10.72"]);
  });

  it("leaves a mark empty when it cannot be read or is not plausible", () => {
    expect(marks("10.72w", "10.80")).toEqual([null, "10.80"]);
    expect(marks("1:42.43", "10.80")).toEqual([null, "10.80"]);
    expect(marks("12", "10.80")).toEqual([null, "10.80"]);
  });

  it("keeps neither when the SB beats the PB: the columns are doubtful", () => {
    expect(marks("10.72", "10.40")).toEqual([null, null]);
    expect(marks("8050", "8125", points)).toEqual([null, null]);
  });

  it("keeps no mark for a discipline of unknown rules", () => {
    const printed = { name: "NOUVEAU Zed", countryCode: "FRA", personalBest: "10.40" };
    const [m] = matchProgram(
      [{ ...final("800m", []), athletes: [printed] }],
      disciplines,
      athletes,
    );
    expect(m!.athletes[0]!.row.personalBest).toBeNull();
  });
});

describe("isNearName", () => {
  it("asks about a known athlete under another first name, of the same sex only (#2924)", () => {
    const known = [
      { athleteId: "m", name: "Mondo Inventis", countryCode: "FRA", gender: "M" as const },
      { athleteId: "f", name: "Ada Inventis", countryCode: "FRA", gender: "F" as const },
    ];
    const [m] = matchProgram([final("800m", ["INVENTIS Armandus"])], disciplines, known);
    const [line] = m!.athletes;
    expect(line).toMatchObject({
      status: "ambiguous",
      row: { name: "Armandus Inventis", countryCode: "FRA" },
      choices: [{ athleteId: "m" }],
    });
    expect(isNearName(line!)).toBe(true);
  });

  it("asks too when the code printed is no country, and keeps the code as printed (#2924)", () => {
    const printed = {
      ...final("800m", []),
      athletes: [{ name: "DUPONT Marc", countryCode: "QQQ" }],
    };
    const [m] = matchProgram([printed], disciplines, athletes);
    expect(m!.athletes[0]).toMatchObject({ status: "ambiguous", row: { countryCode: "QQQ" } });
  });

  it("no longer asks about a spelling kept for the athlete (#2924)", () => {
    const known = [{ ...athletes[0]!, variants: ["Jeannot Dupont"] }];
    const [m] = matchProgram([final("800m", ["DUPONT Jeannot"])], disciplines, known);
    expect(m!.athletes.map((l) => [l.status, isNearName(l)])).toEqual([["matched", false]]);
  });

  it("asks the admin about a name close to a known one, never about the same name", () => {
    const [m] = matchProgram(
      [final("800m", ["DUPONT Jean", "DUPONTE Jean", "NOUVEAU Paul"])],
      disciplines,
      athletes,
    );
    expect(m!.athletes.map(isNearName)).toEqual([false, true, false]);
  });
});

describe("two known athletes whose names mirror each other (#3372)", () => {
  const known = [
    { athleteId: "a1", name: "Li Wei", countryCode: "CHN", gender: "M" as const },
    { athleteId: "a2", name: "Wei Li", countryCode: "CHN", gender: "M" as const },
  ];
  const lines = (...names: string[]) =>
    matchProgram(
      [{ ...final("800m", []), athletes: names.map((name) => ({ name, countryCode: "CHN" })) }],
      disciplines,
      known,
    )[0]!.athletes;

  it("matches two athletes whose names mirror each other, as the program created them", () => {
    expect(lines("LI Wei", "WEI Li")).toMatchObject([
      { status: "matched", athlete: { athleteId: "a2" } },
      { status: "matched", athlete: { athleteId: "a1" } },
    ]);
    expect(lines("LI Wei", "WEI Li").map(isNearName)).toEqual([false, false]);
  });

  it.each(["Li Wei", "Wei Li", "LI WEI"])(
    "asks about « %s »: no capitals tell the surname",
    (name) => {
      expect(lines(name)[0]).toMatchObject({ status: "ambiguous" });
    },
  );

  const abroad = [{ ...known[0]!, countryCode: "SGP" }, known[1]!];
  const readFrom = (countryCode: string, athletes = abroad) =>
    matchProgram(
      [{ ...final("800m", []), athletes: [{ name: "LI Wei", countryCode }] }],
      disciplines,
      athletes,
    )[0]!.athletes[0];

  it.each(["SGP", "USA"])(
    "asks when the athlete the capitals tell is not of the country read, %s (#3392)",
    (countryCode) => {
      expect(readFrom(countryCode)).toMatchObject({
        status: "ambiguous",
        choices: [{ athleteId: "a1" }, { athleteId: "a2" }],
      });
    },
  );

  // "" is a line without a country, QQQ a code that is none.
  it.each(["CHN", "", "QQQ"])(
    "follows the capitals when the country read is theirs or unknown: « %s » (#3392)",
    (countryCode) => {
      expect(readFrom(countryCode)).toMatchObject({
        status: "matched",
        athlete: { athleteId: "a2" },
      });
    },
  );

  it("links the only athlete of the name read, whatever their country (#3392)", () => {
    expect(readFrom("USA", [known[1]!])).toMatchObject({
      status: "matched",
      athlete: { athleteId: "a2" },
    });
  });

  it("asks for each of two mirrored lines whose countries are swapped (#3394)", () => {
    const lines = [
      { name: "LI Wei", countryCode: "SGP" },
      { name: "WEI Li", countryCode: "CHN" },
    ];
    const [event] = matchProgram([{ ...final("800m", []), athletes: lines }], disciplines, abroad);
    expect(event!.athletes.map((a) => a.status)).toEqual(["ambiguous", "ambiguous"]);
  });

  it("asks too when the name read is another spelling of the one from abroad (#3394)", () => {
    const spelt = [abroad[0]!, { ...abroad[1]!, name: "Willy Li", variants: ["Wei Li"] }];
    expect(readFrom("SGP", spelt)).toMatchObject({ status: "ambiguous" });
    expect(readFrom("CHN", spelt)).toMatchObject({
      status: "matched",
      athlete: { athleteId: "a2" },
    });
  });

  it("asks when two athletes bear the very name read, and never takes one of the other sex", () => {
    const report = (athletes: object[]) =>
      matchProgram(
        [{ ...final("800m", []), athletes: [{ name: "LI Wei", countryCode: "CHN" }] }],
        disciplines,
        athletes as typeof known,
      )[0]!.athletes[0];
    expect(report([...known, { ...known[1]!, athleteId: "a3" }])).toMatchObject({
      status: "ambiguous",
    });
    expect(report([known[0]!, { ...known[1]!, gender: "F" }])).toMatchObject({
      status: "matched",
      athlete: { athleteId: "a1" },
    });
  });
});
