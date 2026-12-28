import { writePdf, type Placed } from "./pdf";
import type { Entry, Meeting, Race } from "./start-list";

/** Left edge of each column: Lane, Name, Nat, Date of Birth, Sport Class, PB, SB, World Ranking. */
const COLUMNS = [40, 75, 235, 275, 350, 410, 460, 510];
const TOP = 770;
const BOTTOM = 70;
const LINE = 13;

/** One printed line: its cells, and the height it takes. */
type Line = { cells: Omit<Placed, "y">[]; height: number };
const row = (cells: string[], height = LINE): Line => ({
  // An empty cell prints nothing: the next ones keep their column.
  cells: cells.flatMap((text, i) => (text ? [{ x: COLUMNS[i]!, text }] : [])),
  height,
});

const printEntry = (e: Entry) =>
  row([e.lane, e.pacer ? `${e.name} (PM)` : e.name, e.country, e.born, "", e.pb, e.sb, e.ranking]);

/** The lines of a race that stay together: its title, its time, the header on three levels. */
function heading(race: Race): Line[] {
  const start = `Start Time: ${race.time}`;
  const relay = race.teams.length > 0;
  return [
    { cells: [{ x: 40, text: race.title, size: 12, bold: true }], height: 26 },
    { cells: [{ x: 40, text: race.round ? `${race.round} ${start}` : start }], height: LINE },
    { cells: [{ x: COLUMNS[7]!, text: "World", size: 6 }], height: 10 },
    relay
      ? row(["Lane", "Nat", "Nation", "", "Sport Class", "NR", "SB"], 6)
      : row(["Lane", "Name", "Nat", "Date of Birth", "Sport Class", "PB", "SB"], 6),
    { cells: [{ x: COLUMNS[7]!, text: "Ranking", size: 6 }], height: 6 },
  ];
}

function body(race: Race): Line[] {
  if (race.teams.length === 0) return race.entries.map(printEntry);
  return race.teams.flatMap(({ country, nation, runners }, i) => {
    const pair = (from: number) =>
      runners
        .slice(from, from + 2)
        .map((name, k) => `${from + k + 1} - ${name}`)
        .join(" ");
    return [
      row([String(i + 2), country, nation]),
      { cells: [{ x: 90, text: pair(0) }], height: 11 },
      { cells: [{ x: 90, text: pair(2) }], height: 11 },
    ];
  });
}

/** The start lists as the meeting would hand them out: several pages, the same header and footer. */
export function startListPdf(meeting: Meeting): Uint8Array {
  const pages: Placed[][] = [[]];
  let y = TOP;
  const print = ({ cells, height }: Line) => {
    y -= height;
    pages.at(-1)!.push(...cells.map((cell) => ({ ...cell, y })));
  };
  const turn = () => {
    pages.push([]);
    y = TOP;
  };
  for (const race of meeting.races) {
    const top = heading(race);
    const lines = body(race);
    // A title never ends a page; a list does run over to the next one, as in a real document.
    const needed = [...top, ...lines.slice(0, 2)].reduce((sum, line) => sum + line.height, 0);
    if (y - needed < BOTTOM) turn();
    top.forEach(print);
    for (const line of lines) {
      if (y - line.height < BOTTOM) turn();
      print(line);
    }
  }
  if (y - 40 < BOTTOM) turn();
  print({ cells: [{ x: 40, text: "Legend", bold: true }], height: 26 });
  print({ cells: [{ x: 40, text: "PM Pacemaker" }], height: LINE });

  const [year, month, day] = meeting.day.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const inEnglish = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(date);
  const eve = new Date(date.getTime() - 86_400_000).toISOString().slice(0, 10);
  return writePdf(
    pages.map((page, i) => [
      { x: 40, y: 812, text: meeting.name, size: 11, bold: true },
      {
        x: 40,
        y: 799,
        text: `Phare Stadium - ${meeting.city} (${meeting.country})`,
      },
      {
        x: 40,
        y: 786,
        text: inEnglish({ day: "numeric", month: "long", year: "numeric" }),
      },
      { x: 480, y: 812, text: "Start lists", size: 11, bold: true },
      ...page,
      { x: 40, y: 45, text: "Website: deux-phares.example" },
      { x: 480, y: 45, text: `Page ${i + 1} of ${pages.length}` },
      { x: 40, y: 32, text: `printed at ${eve} 19:39` },
    ]),
  );
}
