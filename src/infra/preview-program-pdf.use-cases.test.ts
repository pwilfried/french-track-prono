import { describe, expect, it } from "vitest";

import { createInMemoryDocumentReader, createInMemoryProgramImportStore, fakePdf } from "./index";

import { UseCaseError } from "@/application/errors";
import { importProgramPdf, readChoices, undoProgramImport } from "@/application/import-program-pdf";
import { previewProgramPdf } from "@/application/preview-program-pdf";
import type { ProgramChoices } from "@/domain/program-plan";

const time = { unit: "time", lowerIsBetter: true };
const disciplines = [
  { name: "100 m", ...time, markRange: { min: 9, max: 14 } },
  { name: "800 m", ...time, markRange: { min: 95, max: 160 } },
] as never[];
const world = (athletes: { athleteId: string; name: string; countryCode: string }[] = []) =>
  previewProgramPdf({
    documents: createInMemoryDocumentReader(),
    disciplines: { list: async () => disciplines },
    athletes: { list: async () => athletes },
    programs: { finals: async () => [], marks: async () => [] },
  });

const page = [
  ["Meeting Exemple League"],
  ["Phare Stadium - London (GBR)"],
  ["30 December 2026"],
  ["100m Men"],
  ["Start Time: 15:30"],
  ["1", "DUPONT Victor", "FRA", "2004"],
  ["110m Hurdles Men"],
  ["Heat 1 Start Time: 16:55"],
  ["1", "MARTIN-TEST Jean", "FRA"],
  ["800m Men"],
  ["Start Time: 09:10"],
  ["4-1", "ALPHA Bruno", "FRA"],
];

describe("previewProgramPdf", () => {
  it("previews finals, leaves heats out and tells the day and city printed", async () => {
    const preview = await world().execute({
      competition: "c",
      source: { kind: "pdf", bytes: fakePdf([page]) },
    });
    expect(preview.events.map((e) => e.final.discipline)).toEqual(["100m", "800m"]);
    expect(preview.events[0]!.discipline?.name).toBe("100 m");
    expect(preview.skipped).toHaveLength(1);
    expect(preview.events.map((e) => e.final.day)).toEqual(["2026-12-30", "2026-12-30"]);
    expect(preview.heading).toEqual({
      days: [{ from: "2026-12-30", to: "2026-12-30" }],
      city: "London",
    });
  });

  it("refuses a file that is not a PDF", async () => {
    await expect(
      world().execute({
        competition: "c",
        source: { kind: "pdf", bytes: new TextEncoder().encode("hello") },
      }),
    ).rejects.toMatchObject({ code: "PROGRAM_PDF_UNREADABLE" });
  });

  it("refuses a scan with no text, and a PDF with too many pages", async () => {
    await expect(
      world().execute({ competition: "c", source: { kind: "pdf", bytes: fakePdf([[["x"]]]) } }),
    ).rejects.toBeInstanceOf(UseCaseError);
    await expect(
      world().execute({
        competition: "c",
        source: { kind: "pdf", bytes: fakePdf(Array(51).fill(page)) },
      }),
    ).rejects.toMatchObject({ code: "PROGRAM_PDF_TOO_LONG" });
  });

  it("refuses a text of no event", async () => {
    await expect(
      world().execute({
        competition: "c",
        source: { kind: "text", text: "Lorem ipsum dolor sit amet, consectetur" },
      }),
    ).rejects.toMatchObject({ code: "PROGRAM_PDF_NO_EVENT" });
  });
});

describe("importProgramPdf", () => {
  const text = [
    "Meeting Exemple League",
    "800m Men",
    "Start Time: 18:45",
    "4-1 ALPHA Bruno FRA 22 FEB 1999 1:42.43 1:43.83 11",
    "5 NOUVEAU Zed BEL 1999",
    "8-1 SIGMA Patryk (PM) POL 6 OCT 1998",
  ].join("\n");
  const settled = (over: Partial<ProgramChoices> = {}): ProgramChoices => ({
    zone: "Europe/London",
    cuts: [],
    ignored: [],
    names: {},
    times: {},
    removed: [],
    countries: {},
    ...over,
  });

  function setUp() {
    const store = createInMemoryProgramImportStore([
      { athleteId: "a1", name: "Bruno Alpha", countryCode: "FRA" },
    ]);
    store.addCompetition("meeting-2099");
    const programs = store.session({ isAdmin: true });
    const ports = {
      documents: createInMemoryDocumentReader(),
      disciplines: { list: async () => disciplines },
      athletes: { list: async () => store.catalogue() },
      programs,
      competitions: {
        find: async (slug: string) =>
          slug === "meeting-2099" ? { startsOn: "2099-06-28", endsOn: "2099-06-28" } : null,
      },
    };
    return { store, programs, ports };
  }

  it("creates the program read again on the server, at the stadium's time, pacers left out", async () => {
    const { store, programs, ports } = setUp();
    const summary = await importProgramPdf(ports).execute({
      competition: "meeting-2099",
      source: { kind: "text", text },
      choices: settled(),
    });
    expect(summary).toEqual({ created: 1, updated: 0, entries: 2, athletes: 1 });
    const [final] = (await programs.finals("meeting-2099")) as Exclude<
      Awaited<ReturnType<typeof programs.finals>>,
      "not_admin"
    >;
    expect(final!.startsAt).toBe("2099-06-28T17:45:00.000Z");
    expect(final!.entrants.map((a) => a.name)).toEqual(["Bruno Alpha", "Zed Nouveau"]);
    expect(store.catalogue().some((a) => a.name.includes("SIGMA"))).toBe(false);
  });

  it("asks about a usual first name once, then recognises the other spelling (#2924)", async () => {
    const { store, ports } = setUp();
    const source = { kind: "text" as const, text: text.replace("ALPHA Bruno", "ALPHA Brunelin") };
    const run = (names: Record<string, string>) =>
      importProgramPdf(ports).execute({
        competition: "meeting-2099",
        source,
        choices: readChoices(settled({ names })),
      });
    await expect(run({})).rejects.toMatchObject({ code: "PROGRAM_NOT_SETTLED" });
    expect(store.catalogue()).toHaveLength(1);
    expect(await run({ "0:0": "a1" })).toMatchObject({ athletes: 1 });

    const preview = () => previewProgramPdf(ports).execute({ competition: "meeting-2099", source });
    expect((await preview()).events[0]!.athletes[0]).toMatchObject({
      status: "matched",
      athlete: { athleteId: "a1" },
    });
    // Undone: linked by mistake, the question comes back.
    await undoProgramImport({ programs: ports.programs }).execute({ competition: "meeting-2099" });
    expect((await preview()).events[0]!.athletes[0]).toMatchObject({ status: "ambiguous" });
  });

  const relayText = [
    "Meeting Exemple League",
    "4x100m Relay Women",
    "Start Time: 21:48",
    "1 FRA France",
    "2 ZZZ Atlantis",
  ].join("\n");
  const relayPorts = (ports: ReturnType<typeof setUp>["ports"]) => ({
    ...ports,
    disciplines: { list: async () => [{ name: "Relais 4x100 m" }] as never[] },
  });
  const teams = (store: ReturnType<typeof setUp>["store"]) =>
    store
      .catalogue()
      .map((a) => a.name)
      .slice(1);

  it("creates the program without a relay team the admin left out (#3080)", async () => {
    const { store, ports } = setUp();
    const summary = await importProgramPdf(relayPorts(ports)).execute({
      competition: "meeting-2099",
      source: { kind: "text", text: relayText },
      // As the browser sends them: the answers go through the reading of the server.
      choices: readChoices(settled({ countries: { "0:1": "skip" } })),
    });
    expect(summary).toEqual({ created: 1, updated: 0, entries: 1, athletes: 1 });
    expect(teams(store)).toEqual(["France"]);
  });

  it("still refuses a country answer that is neither a country nor « left out » (#3080)", async () => {
    const { ports } = setUp();
    await expect(
      importProgramPdf(relayPorts(ports)).execute({
        competition: "meeting-2099",
        source: { kind: "text", text: relayText },
        choices: readChoices(settled({ countries: { "0:1": "skipped" } })),
      }),
    ).rejects.toMatchObject({ code: "PROGRAM_NOT_SETTLED" });
  });

  it("creates nothing while the stadium's time zone is not chosen", async () => {
    const { programs, ports } = setUp();
    await expect(
      importProgramPdf(ports).execute({
        competition: "meeting-2099",
        source: { kind: "text", text },
        choices: settled({ zone: "" }),
      }),
    ).rejects.toMatchObject({ code: "PROGRAM_NOT_SETTLED" });
    expect(await programs.finals("meeting-2099")).toEqual([]);
  });

  it("names the final the database refuses, created by someone else meanwhile (#2918)", async () => {
    const { programs, ports } = setUp();
    const input = {
      competition: "meeting-2099",
      source: { kind: "text" as const, text },
      choices: settled(),
    };
    await importProgramPdf(ports).execute(input);
    let reads = 0;
    const stale = {
      ...ports,
      // An older version of the plan: the final is not seen at the preview.
      programs: {
        ...programs,
        finals: async (c: string) => (reads++ === 0 ? [] : programs.finals(c)),
      },
    };
    await expect(importProgramPdf(stale).execute(input)).rejects.toMatchObject({
      code: "PROGRAM_DUPLICATE",
      duplicate: { kind: "final", discipline: "800 m", gender: "M" },
    });
  });

  it("names the athlete the database refuses, already in the catalogue (#2918)", async () => {
    const { store, ports } = setUp();
    let reads = 0;
    const stale = {
      ...ports,
      athletes: { list: async () => (reads++ === 0 ? [] : store.catalogue()) },
    };
    await expect(
      importProgramPdf(stale).execute({
        competition: "meeting-2099",
        source: { kind: "text", text },
        choices: settled(),
      }),
    ).rejects.toMatchObject({
      code: "PROGRAM_DUPLICATE",
      duplicate: { kind: "athlete", name: "Bruno Alpha", countryCode: "FRA" },
    });
  });

  it("adds the newcomers of a new version and undoes the last import", async () => {
    const { programs, ports } = setUp();
    const run = (t: string) =>
      importProgramPdf(ports).execute({
        competition: "meeting-2099",
        source: { kind: "text", text: t },
        choices: settled(),
      });
    await run(text);
    const summary = await run(`${text}\n6 TROIS Leo ESP 2001`);
    expect(summary).toEqual({ created: 0, updated: 1, entries: 1, athletes: 1 });
    await undoProgramImport({ programs }).execute({ competition: "meeting-2099" });
    const finals = await programs.finals("meeting-2099");
    expect(finals !== "not_admin" && finals[0]!.entrants).toHaveLength(2);
  });

  it("keeps the PB and SB of the PDF: at once for a new athlete, once confirmed for a known one (#2921)", async () => {
    const { store, programs, ports } = setUp();
    const source = {
      kind: "pdf" as const,
      bytes: fakePdf([
        [
          ["Meeting Exemple League"],
          ["800m Men"],
          ["Start Time: 18:45"],
          ["Lane", "Name", "Nat", "Date of Birth", "PB", "SB", "Ranking"],
          ["1", "ALPHA Bruno", "FRA", "22 FEB 1999", "1:42.43", "", "11"],
          ["2", "NOUVEAU Zed", "BEL", "1999", "", "1:45.10", "902"],
        ],
      ]),
    };
    const run = (choices: Partial<ProgramChoices>) =>
      importProgramPdf(ports).execute({
        competition: "meeting-2099",
        source,
        choices: settled(choices),
      });
    await expect(run({})).rejects.toMatchObject({ code: "PROGRAM_NOT_SETTLED" });
    await run({ marks: "take" });
    const created = store.catalogue().find((a) => a.name === "Zed Nouveau")!.athleteId;
    expect(await programs.marks("meeting-2099", ["a1", created], ["800 m"])).toEqual([
      { athleteId: "a1", discipline: "800 m", pr: "1:42.43", sb: null },
      { athleteId: created, discipline: "800 m", pr: null, sb: "1:45.10" },
    ]);
    // The same PDF again: the files have these marks, nothing is left to ask.
    await run({});
  });

  it("gives the preview the relay teams of the catalogue, and only them (#2995)", async () => {
    const { ports } = setUp();
    const team = { athleteId: "t1", name: "France", countryCode: "FRA", gender: "M" as const };
    const preview = await previewProgramPdf({
      ...ports,
      athletes: {
        list: async () => [
          { athleteId: "a1", name: "Bruno Alpha", countryCode: "FRA" },
          { ...team, team: true },
        ],
      },
    }).execute({ competition: "meeting-2099", source: { kind: "text", text } });
    expect(preview.teams).toEqual([{ ...team, team: true }]);
  });

  it("refuses the undo of a program someone predicted", async () => {
    const { store, programs, ports } = setUp();
    await importProgramPdf(ports).execute({
      competition: "meeting-2099",
      source: { kind: "text", text },
      choices: settled(),
    });
    store.predict("meeting-2099-m-800-m", "a1");
    await expect(
      undoProgramImport({ programs }).execute({ competition: "meeting-2099" }),
    ).rejects.toMatchObject({ code: "PROGRAM_UNDO_PREDICTED" });
  });
});
