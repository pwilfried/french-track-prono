import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { startApp, stopApp } from "./app";
import { CLOSE, OUTPUT, folderOf, sendStep, serve, type Outcome } from "./browser";
import { advance, advanceAll, loadDemoSet, type Moved } from "./database";
import { playEvening } from "./evening";
import { PUBLISHED, scoreFinal, totals, type Final, type Rules } from "./points";
import { INCIDENTS, inventResults, resultsText, type Incident } from "./results";
import { ROLES } from "./roles";
import { FLAWS, inventMeeting, type Flaw } from "./start-list";
import { startListPdf } from "./start-list-pdf";

const USAGE = `npm run rehearsal -- <command>   (docs/repetition/README.md)

  base [--reset]            the demo set and the catalogue; --reset empties the local base first
  <role> [--width 320] [--show]
                            opens the browser of a role, signed up: ${Object.keys(ROLES).join(", ")}
  <role> '<step>'           plays a step there: JavaScript with page, context, expect and code(),
                            or the path of a .js file
  meeting [--day YYYY-MM-DD] [--seed N] [--without flaw,incident]
                            the PDF of the start lists, and the results to paste
  advance <slug>… [--days N] [--minutes N] [--late-members-ok]
                            lets time pass for these competitions
  advance --all [--days N] [--minutes N]
                            lets time pass for the whole game: predictions, leagues, accounts too
  points <file.json>        works the points out, apart from the app
  evening [--players 100,500,1000]
                            a full evening, that many players at once, step after step
  stop                      closes the browsers and the app`;

const whole = (name: string, given: string | undefined, usual: number) => {
  if (given === undefined) return usual;
  if (!/^\d+$/.test(given)) throw new Error(`--${name} takes a whole number`);
  return Number(given);
};

const tomorrowInParis = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(
    new Date(Date.now() + 86_400_000),
  );

export async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      reset: { type: "boolean" },
      width: { type: "string" },
      show: { type: "boolean" },
      serve: { type: "boolean" },
      day: { type: "string" },
      seed: { type: "string" },
      without: { type: "string" },
      days: { type: "string" },
      minutes: { type: "string" },
      "late-members-ok": { type: "boolean" },
      all: { type: "boolean" },
      players: { type: "string" },
    },
  });
  const [command, ...rest] = positionals;
  if (command && command in ROLES) {
    const width = whole("width", values.width, 390);
    if (values.serve) return serve(command, width, values.show === true);
    if (rest.length === 0) return openRole(command, width, values.show === true);
    return playStep(command, rest.join(" "));
  }
  switch (command) {
    case "base":
      if (values.reset) execFileSync("supabase", ["db", "reset", "--local"], { stdio: "inherit" });
      await loadDemoSet();
      return console.log("Demo set and catalogue loaded.");
    case "meeting":
      return writeMeeting(
        values.day ?? tomorrowInParis(),
        whole("seed", values.seed, 1),
        values.without?.split(",") ?? [],
      );
    case "advance": {
      const step = {
        days: whole("days", values.days, 0),
        minutes: whole("minutes", values.minutes, 0),
      };
      if (values.all && rest.length > 0) throw new Error("--all moves everything: no competition");
      const moved: Moved & { seasonsChanged?: number } = values.all
        ? await advanceAll(step)
        : await advance(rest, step, { acceptLateMembers: values["late-members-ok"] });
      if (moved.seasonsChanged) {
        console.log(
          `!  ${moved.seasonsChanged} competition(s) now belong to another season: say it in the journal.`,
        );
      }
      return console.log(
        `${moved.events} event(s) moved. Next lock: ${moved.nextLock ? `${moved.nextLock} (Paris)` : "none left"}.`,
      );
    }
    case "points":
      return printPoints(rest[0]);
    case "evening":
      return evening(values.players ?? "100,500,1000");
    case "stop":
      for (const name of Object.keys(ROLES)) await sendStep(name, CLOSE);
      await stopApp();
      return console.log("Browsers and app closed.");
    default:
      console.log(USAGE);
      if (command) throw new Error(`unknown command: ${command}`);
  }
}

/** Opens the browser of a role in the background, and waits until it is signed up. */
async function openRole(name: string, width: number, show: boolean): Promise<void> {
  await startApp();
  if (await sendStep(name, "")) return console.log(`${name} is already open.`);
  const logFile = join(folderOf(name), "browser.log");
  const log = openSync(logFile, "w");
  const browser = spawn(
    process.execPath,
    ["rehearsal/run.mjs", name, "--serve", "--width", String(width), ...(show ? ["--show"] : [])],
    { detached: true, stdio: ["ignore", log, log] },
  );
  let gone = false;
  browser.on("exit", () => (gone = true));
  browser.unref();
  for (let attempt = 0; attempt < 240 && !gone; attempt++) {
    const outcome = await sendStep(name, "");
    if (outcome) {
      console.log(`${name}, « ${ROLES[name]!.pseudo} » : ${ROLES[name]!.plays}.`);
      return report(outcome);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${name} could not enter the app:\n${readFileSync(logFile, "utf8").trim()}`);
}

async function playStep(name: string, given: string): Promise<void> {
  const step = /\.m?js$/.test(given) && existsSync(given) ? readFileSync(given, "utf8") : given;
  const outcome = await sendStep(name, step);
  if (!outcome) throw new Error(`${name} is not open: npm run rehearsal -- ${name}`);
  report(outcome);
  if (!outcome.ok) process.exitCode = 1;
}

function report({ ok, said, url, ms, problems, picture, text }: Outcome): void {
  console.log(`${ok ? "ok" : "KO"}  ${ms} ms  ${url}`);
  if (said) console.log(said);
  for (const problem of problems) console.log(`!  ${problem}`);
  console.log(`${picture}\n${text}`);
}

/** Plays a full evening and keeps its figures; a step that breaks ends the command with an error. */
async function evening(given: string): Promise<void> {
  const steps = given.split(",").map((step) => whole("players", step, 0));
  if (steps.some((step) => step < 100 || step % 50 !== 0)) {
    throw new Error("--players takes steps of 100 players or more, by fifties: 100,500,1000");
  }
  const reports = await playEvening(steps, console.log);
  mkdirSync(OUTPUT, { recursive: true });
  const file = join(OUTPUT, "evening.json");
  writeFileSync(file, JSON.stringify(reports, null, 2));
  console.log(`\n${file}`);
  if (reports.some((report) => report.problems.length > 0)) process.exitCode = 1;
}

/** The PDF, the results to paste, and what a careful admin should get, to compare with the app. */
function writeMeeting(day: string, seed: number, without: string[]): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("--day takes a day: 2027-06-12");
  const unknown = without.filter((name) => !(name in FLAWS) && !(name in INCIDENTS));
  if (unknown.length > 0) {
    throw new Error(
      `unknown: ${unknown.join(", ")}. Flaws: ${Object.keys(FLAWS).join(", ")}. Incidents: ${Object.keys(INCIDENTS).join(", ")}.`,
    );
  }
  const meeting = inventMeeting({ day, seed, without: without as Flaw[] });
  const results = inventResults(meeting, { seed, without: without as Incident[] });
  const folder = join(OUTPUT, `meeting-${day}-${seed}`);
  mkdirSync(folder, { recursive: true });
  const files = {
    "start-lists.pdf": startListPdf(meeting),
    "results.txt": resultsText(results),
    "expected.json": JSON.stringify({ meeting, results }, null, 2),
  };
  for (const [file, content] of Object.entries(files)) {
    writeFileSync(join(folder, file), content);
    console.log(join(folder, file));
  }
}

function printPoints(file: string | undefined): void {
  if (!file) throw new Error("points takes a .json file (docs/repetition/README.md)");
  const { finals, rules } = JSON.parse(readFileSync(file, "utf8")) as {
    finals: Final[];
    rules?: Partial<Rules>;
  };
  const all = { ...PUBLISHED, ...rules };
  for (const final of finals) {
    console.log(`\n${final.name}`);
    for (const [player, score] of Object.entries(scoreFinal(final, all))) {
      console.log(
        `  ${player} : ${score.general} au général, ${score.league} en ligue (${score.detail.join(" ; ")})`,
      );
    }
  }
  console.log("\nTotal");
  for (const { player, general, league } of totals(finals, all)) {
    console.log(`  ${player} : ${general} au général, ${league} en ligue`);
  }
}
