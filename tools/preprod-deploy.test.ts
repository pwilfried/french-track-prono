import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const script = resolve("ci/preprod/deploy.sh");

const executable = (path: string, body: string) => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};

// Runs the script with a fake curl answering `code` and `body` (headers and body files), and a
// fake ci/vercel-deploy.sh (deploy + smoke test) that records the address it was given.
function run(code: string, body: string) {
  const root = mkdtempSync(join(tmpdir(), "preprod-deploy-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  const deployed = join(root, "deployed");
  const summary = join(root, "summary");
  executable(
    join(bin, "curl"),
    `while [ $# -gt 0 ]; do
  case "$1" in
    -D) printf 'HTTP/2 ${code}\\r\\n' > "$2"; shift ;;
    -o) printf '%s' '${body}' > "$2"; shift ;;
  esac
  shift
done
printf '${code}'`,
  );
  const deploy = join(root, "vercel-deploy.sh");
  executable(deploy, `echo "$1" > "${deployed}"`);
  const result = spawnSync("bash", [script], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      VERCEL_DEPLOY: deploy,
      GITHUB_STEP_SUMMARY: summary,
    },
  });
  return {
    status: result.status,
    output: result.stdout + result.stderr,
    deployed: existsSync(deployed) ? readFileSync(deployed, "utf8").trim() : null,
    summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
  };
}

describe("ci/preprod/deploy.sh", () => {
  it("deploys and smoke-tests the Vercel pre-production when Vercel answers", () => {
    const { status, deployed } = run("200", "French Track Prono");

    expect(status).toBe(0);
    expect(deployed).toBe("https://french-track-preprod.vercel.app");
  });

  it("deploys when the site fails for another reason: the smoke test reports it", () => {
    expect(run("500", "Internal Server Error").deployed).toBe(
      "https://french-track-preprod.vercel.app",
    );
  });

  it("stays green with one line in the summary when the Vercel team is paused", () => {
    const { status, deployed, summary } = run("503", "DEPLOYMENT_PAUSED");

    expect(status).toBe(0);
    expect(deployed).toBeNull();
    expect(summary).toContain("503 DEPLOYMENT_PAUSED");
    expect(summary.trim().split("\n")).toHaveLength(1);
  });
});

describe("preprod.yml", () => {
  const workflow = readFileSync(".github/workflows/preprod.yml", "utf8");
  const deploy = workflow.slice(workflow.indexOf("\n  deploy:"), workflow.indexOf("\n  e2e:"));

  it("never deploys to Vercel at a merge, only after a green e2e pass or by hand", () => {
    expect(deploy).toContain(
      "if: ${{ github.event_name == 'workflow_dispatch' && !cancelled() && !failure() }}",
    );
    expect(deploy).toContain("needs: [database, e2e]");
  });
});
