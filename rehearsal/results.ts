// The results of the invented meeting, as the text an admin copies from a results page, with what
// happens on a real evening. Same idea as the start list: to add an incident, add an entry.
import { createDraw } from "./draw";
import { hundredths, writeMark } from "./marks";
import type { Meeting, Race } from "./start-list";

type Status = "DNS" | "DNF" | "DQ" | "NM";
export type ResultLine = {
  /** Shared by tied athletes; null for who has no place. */
  place: number | null;
  name: string;
  country: string;
  /** The mark, or what is printed instead. */
  mark: string | Status;
  /** "PB", "SB", or the reason of a disqualification. */
  note: string;
};
export type RaceResult = {
  title: string;
  /** "+0.4"; null where no wind is read. */
  wind: string | null;
  lines: ResultLine[];
  incidents: string[];
};

const WITH_WIND = /^(?:100m|200m|Long Jump)/;

/** Everybody finishes, best mark first; every line has its own place. */
function cleanResult(race: Race, seed: number): RaceResult {
  const draw = createDraw(seed);
  const better = race.unit === "time" ? -1 : 1;
  const runners =
    race.teams.length > 0
      ? race.teams.map((t) => ({ name: t.nation, country: t.country, pb: "", sb: "" }))
      : race.entries.filter((e) => !e.pacer);
  const step = Math.max(1, Math.round(race.mark * 0.002));
  // Marks all different: a tie is an incident, never an accident.
  const marks = new Set<number>();
  const lines = runners
    .map((runner) => {
      const usual = hundredths(runner.sb) ?? hundredths(runner.pb) ?? race.mark;
      let value = usual + draw.int(-3, 6) * step * -better;
      while (marks.has(value)) value -= better;
      marks.add(value);
      return { runner, value };
    })
    .sort((a, b) => (a.value - b.value) * -better)
    .map(({ runner, value }, i): ResultLine => {
      const beats = (mark: string) => {
        const known = hundredths(mark);
        return known !== null && (value - known) * better > 0;
      };
      const note = beats(runner.pb) ? "PB" : beats(runner.sb) ? "SB" : "";
      return {
        place: i + 1,
        name: runner.name,
        country: runner.country,
        mark: writeMark(value, race.unit),
        note,
      };
    });
  return { title: race.title, wind: null, lines, incidents: [] };
}

/** One athlete loses the place they had; those behind move up, the athlete goes last. */
function takeOut(result: RaceResult, index: number, mark: Status, note = "") {
  const [out] = result.lines.splice(index, 1);
  if (!out) return;
  for (const line of result.lines) {
    if (line.place !== null && out.place !== null && line.place > out.place) line.place -= 1;
  }
  result.lines.push({ ...out, place: null, mark, note });
}

/** The athlete right behind gets the same mark and the same place; the next place is skipped. */
function tie(result: RaceResult, place: number) {
  const first = result.lines.find((l) => l.place === place);
  const second = result.lines.find((l) => l.place === place + 1);
  if (first && second) Object.assign(second, { place, mark: first.mark, note: "" });
}

/** What goes wrong, each in one final: the title says where. */
export const INCIDENTS = {
  /** The winner is out before the race: everybody's podium moves. */
  falseStart: { in: "100m Women", apply: (r) => takeOut(r, 0, "DQ", "TR16.8") },
  didNotFinish: { in: "1500m Men", apply: (r) => takeOut(r, 2, "DNF") },
  disqualified: { in: "400m Hurdles Women", apply: (r) => takeOut(r, 1, "DQ", "TR22.6.2") },
  didNotStart: { in: "800m Men", apply: (r) => takeOut(r, 3, "DNS") },
  noMark: { in: "Shot Put Women", apply: (r) => takeOut(r, 4, "NM") },
  tieForFirst: { in: "Pole Vault Men", apply: (r) => tie(r, 1) },
  tieForThird: { in: "200m Men", apply: (r) => tie(r, 3) },
} satisfies Record<string, { in: string; apply: (result: RaceResult) => void }>;
export type Incident = keyof typeof INCIDENTS;

/** The results of every final the game plays, incidents included but those of `without`. */
export function inventResults(
  meeting: Meeting,
  { seed = 1, without = [] }: { seed?: number; without?: Incident[] } = {},
): RaceResult[] {
  return meeting.races
    .filter((race) => race.played)
    .map((race, index) => {
      const result = cleanResult(race, seed * 1000 + index);
      if (WITH_WIND.test(race.title)) {
        const wind = createDraw(seed * 77 + index).int(-12, 24);
        result.wind = `${wind < 0 ? "-" : "+"}${(Math.abs(wind) / 10).toFixed(1)}`;
      }
      for (const [name, incident] of Object.entries(INCIDENTS)) {
        if (incident.in !== race.title || without.includes(name as Incident)) continue;
        incident.apply(result);
        result.incidents.push(name);
      }
      return result;
    });
}

/** The text to paste: a title, the wind, then one line per athlete, cells separated by tabs. */
export function resultsText(results: RaceResult[]): string {
  return results
    .map(({ title, wind, lines }) =>
      [
        title,
        ...(wind ? [`Wind: ${wind} m/s`] : []),
        "POS\tATHLETE\tNAT\tMARK\t",
        ...lines.map((l) =>
          [l.place ?? "", l.name, l.country, l.mark, l.note].join("\t").trimEnd(),
        ),
      ].join("\n"),
    )
    .join("\n\n");
}
