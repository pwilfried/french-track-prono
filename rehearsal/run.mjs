// `npm run rehearsal -- <role>`: the one command of the rehearsals (#2928, docs/repetition/README.md).
// Prepares the environment of the local Supabase, whatever .env.local says, then runs
// rehearsal/cli.ts. Refuses any other address before anything else.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { importTs } from "../scripts/service-client.mjs";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

/** The address and keys of the local Supabase (ci/supabase-env.sh). */
function exportLocalSupabase() {
  const folder = mkdtempSync(join(tmpdir(), "rehearsal-env-"));
  const file = join(folder, "env");
  try {
    execFileSync("ci/supabase-env.sh", {
      env: { ...process.env, GITHUB_ENV: file },
      stdio: ["ignore", "ignore", "pipe"],
    });
    for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
      const at = line.indexOf("=");
      process.env[line.slice(0, at)] = line.slice(at + 1);
    }
  } catch {
    throw new Error("no local Supabase here: run `supabase start`.");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

try {
  const { assertLocal } = await importTs("rehearsal/local-only.ts");
  assertLocal(process.env);
  exportLocalSupabase();
  assertLocal(process.env);
  const { main } = await importTs("rehearsal/cli.ts");
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
