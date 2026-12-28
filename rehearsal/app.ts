// The app of the rehearsals: the production build, served by this machine, wired to the local
// Supabase by the environment rehearsal/run.mjs prepares.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { OUTPUT } from "./browser";
import { FLUSH_SECRET } from "./database";
import { LOCAL } from "./local-only";

const PID = join(OUTPUT, "app.pid");
const BUILD_ID = join(".next", "BUILD_ID");
/** Left by startApp: which commit it built, for the local base, and the id that build got. */
const BUILT = join(".next", "rehearsal-build");

/** The mark of the current build: another one (made by hand, wired elsewhere) has another id. */
const buildMark = () => {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  return `${commit} ${existsSync(BUILD_ID) ? readFileSync(BUILD_ID, "utf8") : "no build"}`;
};

/** Vite, which runs these tools, says « development »: the players have the production build. */
const inProduction = () => ({ ...process.env, NODE_ENV: "production" as const });

/** "ours" answers to our secret; "other" is an app started by hand, wired who knows where. */
async function whoAnswers(): Promise<"nobody" | "ours" | "other"> {
  try {
    const response = await fetch(`${LOCAL.app}/api/public-cache`, {
      headers: { "x-flush-secret": FLUSH_SECRET },
    });
    return response.ok ? "ours" : "other";
  } catch {
    return "nobody";
  }
}

/** Builds the app when the last build is not the one of this commit, then serves it. */
export async function startApp(): Promise<void> {
  const answers = await whoAnswers();
  if (answers === "ours") return;
  if (answers === "other") {
    throw new Error(`${LOCAL.app} is taken by an app the rehearsals did not start: stop it first.`);
  }
  mkdirSync(OUTPUT, { recursive: true, mode: 0o700 });
  if (!existsSync(BUILT) || readFileSync(BUILT, "utf8") !== buildMark()) {
    console.log("Building the app (about a minute)…");
    const log = join(OUTPUT, "build.log");
    try {
      const out = openSync(log, "w");
      execFileSync("npm", ["run", "build"], { stdio: ["ignore", out, out], env: inProduction() });
    } catch {
      throw new Error(`the app does not build: see ${log}`);
    }
    writeFileSync(BUILT, buildMark());
  }
  const log = openSync(join(OUTPUT, "app.log"), "a");
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start"], {
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...inProduction(), PUBLIC_CACHE_FLUSH_SECRET: FLUSH_SECRET },
  });
  app.unref();
  writeFileSync(PID, String(app.pid));
  for (let attempt = 0; attempt < 120; attempt++) {
    if ((await whoAnswers()) === "ours") return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`the app did not start: see ${join(OUTPUT, "app.log")}`);
}

/** Stops the app this tool started, and no other. */
export async function stopApp(): Promise<void> {
  if (existsSync(PID) && (await whoAnswers()) === "ours") {
    process.kill(Number(readFileSync(PID, "utf8")));
  }
  rmSync(PID, { force: true });
}
