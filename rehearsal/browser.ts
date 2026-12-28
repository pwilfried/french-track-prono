// The browser of one role: a process that stays open between two commands, so that five people can
// be on the app at the same time, each with their session. Steps reach it through a Unix socket
// that only this user can open.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, expect, type BrowserContext, type Page } from "@playwright/test";

import { waitForHydration } from "../e2e/fixtures";
import { clearMailbox, latestCodeFromMailbox } from "../src/infra/contract/mailbox";
import { totpCode } from "../src/infra/contract/totp";
import { makeAdmin } from "./database";
import { LOCAL, assertLocal } from "./local-only";
import { ROLES, type Role } from "./roles";

/** Everything the rehearsals leave on this machine: never in the repository. */
export const OUTPUT = join(tmpdir(), "french-track-rehearsal");

/** The folder of a role: its session, its screenshots, its log. */
export function folderOf(name: string): string {
  const folder = join(OUTPUT, name);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  return folder;
}
const socketOf = (name: string) => join(folderOf(name), "browser.sock");

/** What a step gave. */
export type Outcome = {
  ok: boolean;
  /** What the step returned, or why it stopped. */
  said: string;
  url: string;
  ms: number;
  /** Server errors, script errors, and answers slower than SLOW. */
  problems: string[];
  /** The page after the step: a picture, and its text as a screen reader has it. */
  picture: string;
  text: string;
};

/** An answer slower than this is a finding (#2852). */
const SLOW = 2_000;

/** Sends a step to the browser of a role; null when it is not open. */
export function sendStep(name: string, step: string): Promise<Outcome | null> {
  return new Promise((resolve, reject) => {
    const call = request({ socketPath: socketOf(name), method: "POST", path: "/" }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (part) => (body += part));
      response.on("end", () => resolve(JSON.parse(body) as Outcome));
    });
    call.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ECONNREFUSED") resolve(null);
      else reject(error);
    });
    call.end(step);
  });
}

/** The step that closes the browser. */
export const CLOSE = "/* close */";

/** Signs the role up, or in, as a person does: the address, the code of the e-mail, the welcome page. */
async function enter(page: Page, role: Role): Promise<void> {
  await page.goto("/connexion");
  if (new URL(page.url()).pathname !== "/connexion") return; // still signed in
  await clearMailbox(role.email);
  await page.getByLabel("Ton e-mail").fill(role.email);
  await page.getByRole("button", { name: "Recevoir mon code" }).click();
  const code = page.getByLabel("Code reçu par e-mail");
  await code.waitFor();
  await code.fill(await latestCodeFromMailbox(role.email));
  await page.getByRole("button", { name: "Me connecter" }).click();
  await page.waitForURL((url) => url.pathname !== "/connexion");
  if (new URL(page.url()).pathname !== "/bienvenue") return;
  await waitForHydration(page);
  await page.getByLabel("Ton pseudo").fill(role.pseudo);
  await page.getByRole("checkbox", { name: /15 ans/ }).check();
  await page.getByRole("checkbox", { name: /j'accepte les conditions/ }).check();
  await page.getByRole("button", { name: /^C'est parti/ }).click();
  await page.waitForURL((url) => url.pathname === "/visite");
  if (role.keepsTour) return;
  await page.getByRole("button", { name: "Passer la visite" }).click();
  await page.waitForURL((url) => url.pathname !== "/visite");
}

/** Sets up the authenticator app of an admin the first time, then types its code (#1296). */
async function passSecondFactor(page: Page, keyFile: string): Promise<void> {
  await page.goto("/admin/securite");
  if (new URL(page.url()).pathname !== "/admin/securite") return;
  const start = page.getByRole("button", { name: "Afficher mon QR code" });
  const code = page.getByLabel("Code de l'appli");
  await start.or(code).first().waitFor();
  if (await start.isVisible()) {
    await start.click();
    writeFileSync(keyFile, (await page.getByTestId("second-factor-secret").innerText()).trim(), {
      mode: 0o600,
    });
  }
  await code.fill(totpCode(readFileSync(keyFile, "utf8")));
  await page.getByRole("button", { name: "Valider" }).click();
  await page.waitForURL((url) => url.pathname !== "/admin/securite");
}

/** Notes what a player would suffer from without the page saying so. */
function watch(context: BrowserContext): string[] {
  const problems: string[] = [];
  const pathOf = (url: string) => url.replace(LOCAL.app, "");
  context.on("weberror", (error) => problems.push(`script: ${error.error().message}`));
  context.on("response", (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} ${pathOf(response.url())}`);
  });
  context.on("requestfinished", (done) => {
    const ms = Math.round(done.timing().responseEnd);
    if (ms > SLOW) problems.push(`${ms} ms ${done.method()} ${pathOf(done.url())}`);
  });
  return problems;
}

/** Opens the browser of a role and serves its steps until it is told to close. */
export async function serve(name: string, width: number, show: boolean): Promise<void> {
  assertLocal(process.env);
  const role = ROLES[name]!;
  const folder = folderOf(name);
  const context = await chromium.launchPersistentContext(join(folder, "session"), {
    headless: !show,
    baseURL: LOCAL.app,
    viewport: { width, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
  });
  context.setDefaultTimeout(15_000);
  const problems = watch(context);
  const page = context.pages()[0] ?? (await context.newPage());
  // A click before React has the page is lost: a step goes on once it has (e2e/fixtures.ts).
  const goto = page.goto.bind(page);
  page.goto = async (...args) => {
    const response = await goto(...args);
    await waitForHydration(page);
    return response;
  };

  const keyFile = join(folder, "second-factor.key");
  await enter(page, role);
  if (role.admin) {
    makeAdmin(role.email);
    await passSecondFactor(page, keyFile);
  }

  let count = 0;
  const play = async (step: string): Promise<Outcome> => {
    problems.length = 0;
    const started = Date.now();
    let ok = true;
    let said = "";
    try {
      const AsyncFunction = (async () => {}).constructor as FunctionConstructor;
      const run = new AsyncFunction("page", "context", "expect", "code", step);
      const given: unknown = await run(page, context, expect, () =>
        totpCode(readFileSync(keyFile, "utf8")),
      );
      said = given === undefined ? "" : typeof given === "string" ? given : JSON.stringify(given);
    } catch (error) {
      ok = false;
      said = error instanceof Error ? error.message : String(error);
    }
    const ms = Date.now() - started;
    // The picture shows the page, not its loading skeleton; the wait is not in the step's time.
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
    const file = join(folder, String(++count).padStart(3, "0"));
    const [picture, text] = [`${file}.png`, `${file}.txt`];
    await page.screenshot({ path: picture, fullPage: true }).catch(() => {});
    writeFileSync(
      text,
      await page
        .locator("body")
        .ariaSnapshot()
        .catch(() => ""),
    );
    const at = new Date().toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris" });
    appendFileSync(
      join(OUTPUT, "steps.log"),
      `${[at, name, ok ? "ok" : "KO", `${ms} ms`, page.url().replace(LOCAL.app, ""), step.replace(/\s+/g, " ")].join("\t")}\n`,
    );
    return { ok, said, url: page.url(), ms, problems: [...problems], picture, text };
  };

  const socket = socketOf(name);
  if (existsSync(socket)) rmSync(socket); // left by a process that was killed
  // One step after the other: two at once would share the page.
  let last: Promise<unknown> = Promise.resolve();
  const server = createServer((incoming, answer) => {
    let step = "";
    incoming.setEncoding("utf8");
    incoming.on("data", (part) => (step += part));
    incoming.on("end", () => {
      last = last.then(async () => {
        const outcome = await play(step);
        answer.end(JSON.stringify(outcome));
        if (step !== CLOSE) return;
        server.close();
        await context.close();
      });
    });
  });
  server.listen(socket);
}
