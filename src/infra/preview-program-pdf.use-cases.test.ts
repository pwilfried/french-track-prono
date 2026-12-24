import { describe, expect, it } from "vitest";

import { createInMemoryDocumentReader, fakePdf } from "./index";

import { UseCaseError } from "@/application/errors";
import { previewProgramPdf } from "@/application/preview-program-pdf";

const disciplines = [{ name: "100 m" }, { name: "800 m" }] as never[];
const world = (athletes: { athleteId: string; name: string; countryCode: string }[] = []) =>
  previewProgramPdf({
    documents: createInMemoryDocumentReader(),
    disciplines: { list: async () => disciplines },
    athletes: { list: async () => athletes },
  });

const page = [
  ["Meeting Exemple League"],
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
  it("previews finals, leaves heats out and suggests the day cut", async () => {
    const preview = await world().execute({
      source: { kind: "pdf", bytes: fakePdf([page]) },
    });
    expect(preview.events.map((e) => e.final.discipline)).toEqual(["100m", "800m"]);
    expect(preview.events[0]!.discipline?.name).toBe("100 m");
    expect(preview.skipped).toHaveLength(1);
    expect(preview.dayCuts).toEqual([1]);
  });

  it("refuses a file that is not a PDF", async () => {
    await expect(
      world().execute({ source: { kind: "pdf", bytes: new TextEncoder().encode("hello") } }),
    ).rejects.toMatchObject({ code: "MEETING_FILE_UNREADABLE" });
  });

  it("refuses a scan with no text, and a PDF with too many pages", async () => {
    await expect(
      world().execute({ source: { kind: "pdf", bytes: fakePdf([[["x"]]]) } }),
    ).rejects.toBeInstanceOf(UseCaseError);
    await expect(
      world().execute({ source: { kind: "pdf", bytes: fakePdf(Array(51).fill(page)) } }),
    ).rejects.toMatchObject({ code: "PROGRAM_PDF_TOO_LONG" });
  });

  it("refuses a text of no event", async () => {
    await expect(
      world().execute({
        source: { kind: "text", text: "Lorem ipsum dolor sit amet, consectetur" },
      }),
    ).rejects.toMatchObject({ code: "PROGRAM_PDF_NO_EVENT" });
  });
});
