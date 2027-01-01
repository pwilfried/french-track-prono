import { describe, expect, it } from "vitest";

// The use cases of the races (#1264), outside-in from the criterion of the issue, run on the
// in-memory fakes of this layer (the application layer cannot import them).

import type { Discipline } from "@/domain/discipline";
import {
  createInMemoryAthleteAdminStore,
  createInMemoryDocumentReader,
  createInMemoryRaceHistoryStore,
  fakePdf,
} from "./index";

import { UseCaseError } from "@/application/errors";
import {
  getAthleteRaces,
  handleRecordProposal,
  previewRaceMeeting,
  saveRaceMeeting,
  setAthleteRaceCount,
  setCompetitionRaceLevel,
  type MeetingSource,
} from "@/application/race-history";

// Fictional athletes and meetings (#1264), in the formats of the real files.
const athletes = [
  {
    athleteId: "a1",
    slug: "oblique",
    name: "Oblique Sevillane",
    countryCode: "JAM",
    birthDate: null,
  },
  { athleteId: "a2", slug: "lea", name: "Léa Écolier", countryCode: "FRA", birthDate: null },
  { athleteId: "a3", slug: "kim", name: "Kim Lee", countryCode: "KOR", birthDate: null },
];

function given(fixture: Parameters<typeof createInMemoryRaceHistoryStore>[0] = {}, admin = "adm") {
  const store = createInMemoryRaceHistoryStore({ admins: ["adm"], athletes, ...fixture });
  const ports = { races: store.session(admin), documents: createInMemoryDocumentReader() };
  const header = {
    meetingId: null,
    name: "Meeting fictif",
    heldOn: "2025-06-01",
    level: "diamond_league",
    kind: "results",
    links: {},
    creates: [] as number[],
    nearLinks: [] as number[],
    takeRecords: false,
  };
  const save = (source: MeetingSource, more: Partial<typeof header> = {}) =>
    saveRaceMeeting(ports).execute({ ...header, ...more, source });
  const races = async (athleteId: string) =>
    (await getAthleteRaces(ports).execute({ athleteId })).seasons;
  return { store, ports, save, races };
}

const text = (t: string): MeetingSource => ({ kind: "text", text: t });

describe("importing a meeting of the past", () => {
  it("counts one race for each athlete linked, from a pasted text", async () => {
    const { save, races } = given();

    await save(text("Oblique Sevillane;100 m\nLEA ECOLIER;200 m\nInconnu Total;100 m"));

    expect((await races("a1"))[0]).toMatchObject({ season: 2025, total: 1 });
    expect((await races("a2"))[0]).toMatchObject({ season: 2025, total: 1 });
  });

  it("counts no race for an athlete whose namesake ran a wheelchair race (#2918)", async () => {
    const { save, races } = given();

    await save(text("Oblique Sevillane;1500m Wheelchair\nKim Lee;100m T54\nLEA ECOLIER;1500 m"));

    expect(await races("a1")).toEqual([]);
    expect(await races("a3")).toEqual([]);
    expect((await races("a2"))[0]?.total).toBe(1);
  });

  it("lists the unknown names in the preview, with the close names to link by hand", async () => {
    const { ports } = given();

    const lines = await previewRaceMeeting(ports).execute({
      source: text("Oblique Sevillane;100 m\nSEVILANE Obliqu;200 m\nInconnu Total;100 m"),
    });

    expect(lines.map((l) => [l.name, l.status])).toEqual([
      ["Oblique Sevillane", "linked"],
      ["SEVILANE Obliqu", "unknown"],
      ["Inconnu Total", "unknown"],
    ]);
  });

  it("links an unknown name the admin chose among the suggestions", async () => {
    const { save, races } = given();

    await save(text("SEVILANE Obliqu;200 m"), { links: { 0: "a1" } });

    expect((await races("a1"))[0]?.total).toBe(1);
  });

  it("recognises next time a name linked by hand (#2924)", async () => {
    const { ports, save } = given();
    const source = text("SEVILANE Obliqu;200 m");
    await save(source, { links: { 0: "a1" } });

    const [line] = await previewRaceMeeting(ports).execute({ source });
    expect(line).toMatchObject({ status: "linked", athlete: { athleteId: "a1" } });
  });

  it("does not link a name to an athlete outside its suggestions", async () => {
    const { save } = given();

    await expect(save(text("Inconnu Total;100 m"), { links: { 0: "a2" } })).rejects.toEqual(
      new UseCaseError("MEETING_NONE_LINKED"),
    );
  });

  describe("creating the unknown athletes (#1914)", () => {
    const list = "Inconnu Total;100m Women;FRA\nNouveau Venu;Long Jump Men;BEL\nSans Pays;100m Men";

    it("creates a confirmed unknown name and counts it in the race", async () => {
      const { ports, save, races } = given();

      await save(text(list), { creates: [0, 1] });

      const catalogue = await ports.races.catalogue();
      const made = catalogue.find((a) => a.name === "Inconnu Total");
      expect(made).toMatchObject({ countryCode: "FRA", slug: "inconnu-total" });
      expect((await races(made!.athleteId))[0]?.total).toBe(1);
      expect(catalogue.some((a) => a.name === "Nouveau Venu")).toBe(true);
    });

    it("creates nothing while the admin has not confirmed", async () => {
      const { ports, save } = given();

      await expect(save(text(list))).rejects.toEqual(new UseCaseError("MEETING_NONE_LINKED"));

      expect((await ports.races.catalogue()).length).toBe(athletes.length);
    });

    it("refuses a line without country or gender", async () => {
      const { ports, save } = given();

      await expect(save(text(list), { creates: [2] })).rejects.toEqual(
        new UseCaseError("MEETING_CREATE_INVALID"),
      );
      expect((await ports.races.catalogue()).length).toBe(athletes.length);
    });

    it("never creates an athlete the catalogue already holds", async () => {
      const { save } = given();

      await expect(
        save(text("SEVILLANE Oblique;100m Women;JAM"), { creates: [0] }),
      ).rejects.toEqual(new UseCaseError("MEETING_CREATE_INVALID"));
    });

    it("refuses a non-admin and more than 100 at once", async () => {
      const { save } = given({}, "player");
      await expect(save(text(list), { creates: [0] })).rejects.toEqual(
        new UseCaseError("NOT_ADMIN"),
      );

      const many = given();
      const big = Array.from(
        { length: 101 },
        (_, i) =>
          `Nom Numero${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))};100m Men;FRA`,
      ).join("\n");
      await expect(
        many.save(text(big), { creates: Array.from({ length: 101 }, (_, i) => i) }),
      ).rejects.toEqual(new UseCaseError("MEETING_CREATE_INVALID"));
    });
  });

  describe("a name almost recognised (#1914)", () => {
    const near = "Lea Ecolie;100m Women;FRA";

    it("is never linked until the admin confirms it", async () => {
      const { save, ports } = given();

      await expect(save(text(near))).rejects.toEqual(new UseCaseError("MEETING_NONE_LINKED"));
      expect((await ports.races.catalogue()).length).toBe(athletes.length);
    });

    it("links it once confirmed and keeps the name read as a variant", async () => {
      const { save, races, ports } = given();

      await save(text(near), { nearLinks: [0] });

      expect((await races("a2"))[0]?.total).toBe(1);
      expect((await ports.races.catalogue()).filter((a) => a.athleteId === "a2")).toHaveLength(2);
      // The next import links the same spelling by itself.
      const preview = await previewRaceMeeting(ports).execute({ source: text(near) });
      expect(preview[0]).toMatchObject({ status: "linked", athlete: { athleteId: "a2" } });
    });

    it("refuses a line that has no near match, and a player", async () => {
      const { save } = given();
      await expect(save(text("Inconnu Total;100m Women;FRA"), { nearLinks: [0] })).rejects.toEqual(
        new UseCaseError("MEETING_CREATE_INVALID"),
      );
      await expect(given({}, "player").save(text(near), { nearLinks: [0] })).rejects.toEqual(
        new UseCaseError("NOT_ADMIN"),
      );
    });

    it("does not propose an athlete of another country", async () => {
      const { save } = given();
      await expect(save(text("Lea Ecolie;100m Women;BEL"), { nearLinks: [0] })).rejects.toEqual(
        new UseCaseError("MEETING_CREATE_INVALID"),
      );
    });
  });

  // Break check of v0.58 (#1966): the admin replays a form or pastes a trapped list.
  describe("attacks on the creation of athletes (#1966)", () => {
    const list = "Inconnu Total;100m Women;FRA";

    it("creates one athlete when the same form is sent twice", async () => {
      const { ports, save } = given();

      await save(text(list), { creates: [0] });
      await expect(save(text(list), { creates: [0] })).rejects.toEqual(
        new UseCaseError("MEETING_CREATE_INVALID"),
      );

      const made = (await ports.races.catalogue()).filter((a) => a.name === "Inconnu Total");
      expect(made).toHaveLength(1);
    });

    it("never makes a second athlete of a name hidden behind invisible characters", async () => {
      for (const hidden of ["Lé​a Écolier", "Léa Éco­lier", "‮Léa Écolier"]) {
        const { ports, save } = given();

        await expect(save(text(`${hidden};100m Women;FRA`), { creates: [0] })).rejects.toEqual(
          new UseCaseError("MEETING_CREATE_INVALID"),
        );
        expect((await ports.races.catalogue()).length).toBe(athletes.length);
      }
    });

    it("leaves no athlete behind when a later check of the same request refuses", async () => {
      const { ports, save } = given();

      await expect(
        save(text("Inconnu Total;100m Women;FRA\nAutre Nom;100m Women;FRA"), {
          creates: [0],
          nearLinks: [1],
        }),
      ).rejects.toEqual(new UseCaseError("MEETING_CREATE_INVALID"));

      expect((await ports.races.catalogue()).length).toBe(athletes.length);
    });

    it("leaves no athlete behind when a start list would replace the results", async () => {
      const { ports, save } = given();
      await save(text("Oblique Sevillane;100m Women;JAM"));

      await expect(
        save(text("Inconnu Total;100m Women;FRA"), { creates: [0], kind: "start_list" }),
      ).rejects.toEqual(new UseCaseError("MEETING_RESULTS_KEPT"));

      expect((await ports.races.catalogue()).length).toBe(athletes.length);
    });

    it("leaves no athlete behind when the meeting reopened does not exist", async () => {
      const { ports, save } = given();

      await expect(
        save(text("Inconnu Total;100m Women;FRA"), {
          creates: [0],
          meetingId: "missing" as unknown as null,
        }),
      ).rejects.toEqual(new UseCaseError("MEETING_NOT_FOUND"));

      expect((await ports.races.catalogue()).length).toBe(athletes.length);
    });

    it("leaves no athlete nor variant behind when the meeting is refused at the last write", async () => {
      // Another admin saves the results in between: the meetings read earlier are stale (#2075).
      const { store, ports } = given();
      const other = { races: store.session("adm"), documents: ports.documents };
      const stale = { ...other, races: { ...other.races, listMeetings: async () => [] } };
      await saveRaceMeeting(other).execute({
        meetingId: null,
        name: "Meeting fictif",
        heldOn: "2025-06-01",
        level: "diamond_league",
        kind: "results",
        links: {},
        source: text("Oblique Sevillane;100m Women;JAM"),
      });

      await expect(
        saveRaceMeeting(stale).execute({
          meetingId: null,
          name: "Meeting fictif",
          heldOn: "2025-06-01",
          level: "diamond_league",
          kind: "start_list",
          links: {},
          creates: [0],
          nearLinks: [1],
          source: text("Inconnu Total;100m Women;FRA\nLea Ecolie;100m Women;FRA"),
        }),
      ).rejects.toEqual(new UseCaseError("MEETING_RESULTS_KEPT"));

      const catalogue = await ports.races.catalogue();
      expect(catalogue.map((a) => a.name).sort()).toEqual(athletes.map((a) => a.name).sort());
    });

    it("refuses a line number outside the report", async () => {
      const { save } = given();

      await expect(save(text(list), { creates: [5] })).rejects.toEqual(
        new UseCaseError("MEETING_CREATE_INVALID"),
      );
      await expect(save(text(list), { nearLinks: [5] })).rejects.toEqual(
        new UseCaseError("MEETING_CREATE_INVALID"),
      );
    });
  });

  it("reads the athletes of a timing PDF", async () => {
    const { save, races } = given();

    await save({
      kind: "pdf",
      bytes: fakePdf([
        [
          ["100m Women"],
          ["Lane", "Name", "Nat", "PB", "SB"],
          ["4", "SEVILLANE Oblique", "JAM", "10.82", "10.95"],
        ],
        [["High Jump Men"], ["1", "LEE Kim", "KOR", "2.31", "2.28"]],
      ]),
    });

    expect((await races("a1"))[0]?.total).toBe(1);
    expect((await races("a3"))[0]?.total).toBe(1);
  });

  it("reads the athletes of a saved results page", async () => {
    const { save, races } = given();
    const html = `<html><body><h2>Women's 200 Metres</h2><table>
      <tr><td>1</td><td>Léa ÉCOLIER</td><td>FRA</td><td>22.41</td></tr></table></body></html>`;

    await save({ kind: "html", bytes: new TextEncoder().encode(html) });

    expect((await races("a2"))[0]?.total).toBe(1);
  });

  it("replaces the list when the meeting is pasted again, without counting twice", async () => {
    const { save, races, ports } = given();

    await save(text("Oblique Sevillane;100 m\nLéa Écolier;100 m"), { kind: "start_list" });
    await save(text("Oblique Sevillane;100 m\nOblique Sevillane;200 m"));

    expect((await races("a1"))[0]?.total).toBe(1);
    expect(await races("a2")).toEqual([]);
    expect(await ports.races.listMeetings()).toHaveLength(1);
  });

  it("refuses a start list over the results of the same meeting", async () => {
    const { save } = given();
    await save(text("Oblique Sevillane;100 m"));

    await expect(save(text("Léa Écolier;100 m"), { kind: "start_list" })).rejects.toEqual(
      new UseCaseError("MEETING_RESULTS_KEPT"),
    );
  });

  it.each([
    [
      "too big",
      { kind: "pdf", bytes: new Uint8Array(5 * 1024 * 1024 + 1) },
      "MEETING_FILE_TOO_BIG",
    ],
    [
      "of too many pages",
      { kind: "pdf", bytes: fakePdf(Array(51).fill([["x"]])) },
      "MEETING_FILE_TOO_BIG",
    ],
    [
      "not a PDF",
      { kind: "pdf", bytes: new TextEncoder().encode("hello") },
      "MEETING_FILE_UNREADABLE",
    ],
    [
      "not a page",
      { kind: "html", bytes: new TextEncoder().encode("just text") },
      "MEETING_FILE_UNREADABLE",
    ],
    [
      "not UTF-8",
      { kind: "html", bytes: new Uint8Array([0xff, 0xfe, 0x3c]) },
      "MEETING_FILE_UNREADABLE",
    ],
    ["empty", { kind: "html", bytes: new Uint8Array() }, "MEETING_EMPTY"],
  ] as const)("refuses a file %s and stores nothing", async (_, source, code) => {
    const { save, ports } = given();

    await expect(save(source as MeetingSource)).rejects.toEqual(new UseCaseError(code));
    expect(await ports.races.listMeetings()).toEqual([]);
  });

  it("refuses a meeting without a name, a date or a level", async () => {
    const { save } = given();

    for (const more of [{ name: " " }, { heldOn: "1 June" }, { level: "local" }, { kind: "x" }]) {
      await expect(save(text("Oblique Sevillane;100 m"), more)).rejects.toEqual(
        new UseCaseError("MEETING_INVALID"),
      );
    }
  });

  it("refuses a player", async () => {
    const { save } = given({}, "ana");

    await expect(save(text("Oblique Sevillane;100 m"))).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});

describe("the PB and SB read in a PDF", () => {
  const sprint: Discipline = {
    name: "100 m",
    family: "sprint",
    unit: "time",
    lowerIsBetter: true,
    tolerance: 0.05,
    chronoMargin: 0.1,
  } as Discipline;
  const pdf = fakePdf([
    [["100m Women"], ["Name", "Nat", "PB", "SB"], ["SEVILLANE Oblique", "JAM", "10.82", "10.95"]],
  ]);

  function world() {
    const w = given();
    const athletesStore = createInMemoryAthleteAdminStore([
      {
        athleteId: "a1",
        slug: "oblique",
        name: "Oblique Sevillane",
        countryCode: "JAM",
        gender: "F",
        disciplines: [{ discipline: "100 m", isPrimary: true }],
        records: [],
        managerPrice: null,
        condition: "fit",
        wikidataStatus: "unknown",
        wikidataId: null,
        worldAthleticsStatus: "unknown",
        worldAthleticsId: null,
        suggestedDisciplines: [],
      },
    ]);
    const athleteAdmin = athletesStore.session({ isAdmin: true });
    return { ...w, athleteAdmin };
  }

  it("are proposed on the athlete page, never written alone", async () => {
    const { save, ports, athleteAdmin } = world();

    await save({ kind: "pdf", bytes: pdf }, { takeRecords: true });

    expect((await getAthleteRaces(ports).execute({ athleteId: "a1" })).proposals).toEqual([
      { discipline: "100 m", kind: "pr", mark: "10.82", meetingName: "Meeting fictif" },
      { discipline: "100 m", kind: "sb", mark: "10.95", meetingName: "Meeting fictif" },
    ]);
    expect((await athleteAdmin.find("oblique"))?.records).toEqual([]);
  });

  it("are not kept unless the admin ticked the box", async () => {
    const { save, ports } = world();

    await save({ kind: "pdf", bytes: pdf });

    expect((await getAthleteRaces(ports).execute({ athleteId: "a1" })).proposals).toEqual([]);
  });

  it("are written when the admin takes one, and the proposal goes", async () => {
    const { save, ports, athleteAdmin } = world();
    await save({ kind: "pdf", bytes: pdf }, { takeRecords: true });

    await handleRecordProposal({ races: ports.races, athletes: athleteAdmin }).execute({
      athleteId: "a1",
      discipline: sprint,
      kind: "pr",
      take: true,
    });

    expect((await athleteAdmin.find("oblique"))?.records).toMatchObject([
      { discipline: "100 m", kind: "pr", mark: "10.82" },
    ]);
    expect((await getAthleteRaces(ports).execute({ athleteId: "a1" })).proposals).toHaveLength(1);
  });
});

describe("the races of the current season", () => {
  it("count the competitions of the game the athlete is entered in, of a level that counts", async () => {
    const { races } = given({
      today: "2027-03-01",
      competitions: [
        { competitionId: "c1", level: "diamond_league", endsOn: "2027-05-30", athleteIds: ["a1"] },
        { competitionId: "c2", level: "other", endsOn: "2027-06-10", athleteIds: ["a1"] },
        { competitionId: "c3", level: "championship", endsOn: "2026-08-10", athleteIds: ["a1"] },
      ],
    });

    const [season] = await races("a1");

    expect(season).toMatchObject({ season: 2027, total: 1 });
    expect(season!.byLevel.diamond_league.counted).toBe(1);
  });

  it("count once a competition of the game imported as a meeting of the same level", async () => {
    const heldOn = new Map([
      ["2027-02-05", 1],
      ["2027-02-07", 1],
      ["2027-02-08", 2],
    ]);
    for (const [day, total] of heldOn) {
      const { save, races } = given({
        today: "2027-03-01",
        competitions: [
          {
            competitionId: "c1",
            level: "diamond_league",
            startsOn: "2027-02-05",
            endsOn: "2027-02-07",
            athleteIds: ["a1"],
          },
        ],
      });
      await save(text("Oblique Sevillane;100 m"), { heldOn: day });

      expect((await races("a1"))[0]?.byLevel.diamond_league.total, day).toBe(total);
    }
  });

  it("follow the level the admin gives a competition", async () => {
    const { races, ports } = given({
      today: "2027-03-01",
      competitions: [
        { competitionId: "c1", level: "other", endsOn: "2027-05-30", athleteIds: ["a1"] },
      ],
    });

    await setCompetitionRaceLevel(ports).execute({ competitionId: "c1", level: "france_elite" });

    expect((await races("a1"))[0]?.byLevel.france_elite.total).toBe(1);
    await expect(
      setCompetitionRaceLevel(ports).execute({ competitionId: "c1", level: "local" }),
    ).rejects.toEqual(new UseCaseError("MEETING_INVALID"));
  });
});

describe("correcting a count by hand", () => {
  it("keeps the correction apart and shows the total", async () => {
    const { save, races, ports } = given();
    await save(text("Oblique Sevillane;100 m"));

    await setAthleteRaceCount(ports).execute({
      athleteId: "a1",
      season: "2025",
      level: "diamond_league",
      count: "3",
    });

    expect((await races("a1"))[0]?.byLevel.diamond_league).toEqual({
      counted: 1,
      adjustment: 2,
      total: 3,
    });
  });

  it.each(["31", "-1", "2.5", ""])("refuses %j races", async (count) => {
    const { ports } = given();

    await expect(
      setAthleteRaceCount(ports).execute({
        athleteId: "a1",
        season: "2025",
        level: "diamond_league",
        count,
      }),
    ).rejects.toEqual(new UseCaseError("RACE_COUNT_INVALID"));
  });

  it("refuses the level « other », which does not count", async () => {
    const { ports } = given();

    await expect(
      setAthleteRaceCount(ports).execute({
        athleteId: "a1",
        season: "2025",
        level: "other",
        count: "2",
      }),
    ).rejects.toEqual(new UseCaseError("RACE_COUNT_INVALID"));
  });
});
