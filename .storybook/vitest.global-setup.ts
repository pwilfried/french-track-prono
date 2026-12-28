import { spawnSync } from "node:child_process";

/**
 * Installs Chromium before the Storybook tests (#2831): the runner of a chain agent has none.
 * Quick when it is already there. If it cannot be installed, says « NOT RUN » and exits 0, like
 * ci/e2e-local.sh: the CI of the PR runs the stories.
 */
export default function installBrowser() {
  const { CI, CLAUDECODE, CHROMIUM_PATH } = process.env;
  // CI is set on an agent's runner too; only Claude Code sets CLAUDECODE. The CI of a PR installs
  // the browser in its own step (ci.yml), and there a missing browser must stay a failure.
  if (CHROMIUM_PATH || (CI && !CLAUDECODE)) return;

  const install = spawnSync("npx", ["playwright", "install", "chromium"], { stdio: "inherit" });
  if (install.status === 0) return;
  console.log("NOT RUN: no Chromium for Playwright. The CI of the PR runs the stories.");
  process.exit(0);
}
