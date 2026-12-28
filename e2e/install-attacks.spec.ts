import { messages } from "../src/app/messages.fr";
import { onPreprod, sql } from "../src/infra/contract/database";
import { clearMailbox, latestCodeFromMailbox } from "../src/infra/contract/mailbox";
import {
  allowInstallOffers,
  expect,
  fillStorage,
  type Page,
  requestsOutside,
  test,
} from "./fixtures";
import { newSignedInPlayer, signIn, signInMail } from "./players";

// The attacks of the v0.75 break check that the app pushes back (#2599): the button of the sign-in
// e-mail, what the device remembers of the install offers, and the install page.

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

// Paths that a browser reads as "//evil.test" once their dots are resolved (#2860).
const DOTTED_OUTSIDE = [
  "/.//evil.test/x",
  "/a/..//evil.test/x",
  "/%2e//evil.test/x",
  "/..//evil.test/x",
];

async function expectRefusedLink(page: Page, link: string) {
  await page.goto(link);
  await expect(page).toHaveURL(/\/connexion\?erreur=lien/);
  await expect(page.getByText(messages.signIn.linkInvalid)).toBeVisible();
}

test.describe("the button of the sign-in e-mail", () => {
  test("never leads to another site", async ({ page }) => {
    const { email } = await newSignedInPlayer(page, "mail-next");
    const outside = requestsOutside(page);

    for (const next of [
      "https://evil.test/",
      "//evil.test/",
      "/\\evil.test/",
      "/\t/evil.test/",
      "/%2F/evil.test/",
      "javascript:location='https://evil.test/'",
      ...DOTTED_OUTSIDE,
    ]) {
      await page.context().clearCookies();
      await page.goto(`/connexion?next=${encodeURIComponent(next)}`);
      await signIn(page, email);
      await expect(page, next).toHaveURL((url) => url.pathname === "/");
    }
    expect(outside).toEqual([]);
  });

  test("works once, and takes the code of the same e-mail with it", async ({ page, browser }) => {
    const { email } = await newSignedInPlayer(page, "mail-once");
    const mail = await signInMail(email, "/profil");
    await page.context().clearCookies();
    await page.goto(mail.link);
    await expect(page).toHaveURL(/\/profil$/);

    // Someone else finds the e-mail afterwards.
    const thief = await browser.newContext();
    try {
      const stolen = await thief.newPage();
      await expectRefusedLink(stolen, mail.link);
      await stolen.goto("/profil");
      await expect(stolen).toHaveURL(/\/connexion/);
      const { status } = await stolen.request
        .post(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/verify`, {
          headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" },
          data: { type: "email", email, token: mail.code },
        })
        .then((response) => ({ status: response.status() }));
      expect(status).toBe(403);
    } finally {
      await thief.close();
    }
  });

  test("no longer works after 10 minutes, nor once a newer e-mail is sent", async ({ page }) => {
    const { email } = await newSignedInPlayer(page, "mail-late");
    await page.context().clearCookies();

    const replaced = await signInMail(email);
    const late = await signInMail(email);
    await expectRefusedLink(page, replaced.link);
    sql(`update auth.users set recovery_sent_at = now() - interval '11 minutes'
         where email = '${email}'`);
    await expectRefusedLink(page, late.link);
  });
});

test("the code typed in the sign-in form never leads to another site", async ({ page }) => {
  // A real e-mail leaves the app here: only towards the local test mailbox (#793).
  test.skip(onPreprod(), "sends a sign-in e-mail");
  const { email } = await newSignedInPlayer(page, "code-next");
  const outside = requestsOutside(page);
  await page.context().clearCookies();
  await clearMailbox(email);
  // Signing up has just made a link: Auth refuses a second one within a second.
  sql(`update auth.users set recovery_sent_at = null where email = '${email}'`);

  await page.goto(`/connexion?next=${encodeURIComponent(DOTTED_OUTSIDE[0])}`);
  await page.getByLabel(messages.signIn.emailLabel).fill(email);
  await page.getByRole("button", { name: messages.signIn.send }).click();
  const code = page.getByLabel(messages.signIn.codeLabel);
  await expect(code).toBeVisible();
  await code.fill(await latestCodeFromMailbox(email));
  await code.press("Enter");

  await expect(page).toHaveURL((url) => url.hostname !== "evil.test" && url.pathname === "/");
  expect(outside).toEqual([]);
});

test("leaving the welcome tour never leads to another site", async ({ page }) => {
  await newSignedInPlayer(page, "tour-next");
  const outside = requestsOutside(page);

  for (const next of DOTTED_OUTSIDE) {
    await page.goto(`/visite?revoir=1&next=${encodeURIComponent(next)}`);
    await page.getByRole("button", { name: "Passer la visite" }).click();
    await expect(page, next).toHaveURL(
      (url) => url.hostname !== "evil.test" && url.pathname === "/",
    );
  }
  expect(outside).toEqual([]);
});

test("what the device remembers, tampered with, neither loops nor blocks the home", async ({
  page,
}) => {
  await newSignedInPlayer(page, "install-memory");
  await allowInstallOffers(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const card = page.getByRole("region", { name: messages.install.card.title });

  for (const memory of [
    "",
    "{",
    "null",
    "[]",
    '"done"',
    '{"refusals":null,"refusedAt":"yesterday"}',
    '{"refusals":-1000000000,"refusedAt":0}',
    '{"refusedAt":9000000000000000}',
  ]) {
    await page.evaluate((value) => {
      localStorage.setItem("ftp.install", value);
      sessionStorage.removeItem("ftp.install.visit");
    }, memory);
    await page.reload();
    await expect(page.getByRole("main"), memory).toBeVisible();
    // Offered or not, one card at most, and « Plus tard » closes it for good.
    if (await card.isVisible()) {
      await card.getByRole("button", { name: messages.install.later }).click();
      await expect(card, memory).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("main")).toBeVisible();
    }
    await expect(card, memory).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("a device emptied between two visits gets the offer again, once", async ({ page }) => {
  await newSignedInPlayer(page, "install-empty");
  await allowInstallOffers(page);
  await page.reload();
  const card = page.getByRole("region", { name: messages.install.card.title });
  await card.getByRole("button", { name: messages.install.later }).click();
  await expect(card).toHaveCount(0);

  await allowInstallOffers(page);
  await page.reload();
  await expect(card).toHaveCount(1);
});

test("on a full storage, « Plus tard » holds for the visit, even once the storage is emptied", async ({
  page,
}) => {
  await newSignedInPlayer(page, "install-full");
  await allowInstallOffers(page);
  await fillStorage(page);
  await page.reload();
  const card = page.getByRole("region", { name: messages.install.card.title });
  await card.getByRole("button", { name: messages.install.later }).click();
  await expect(card).toHaveCount(0);

  // Away and back without a reload, then again with an emptied storage.
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  for (const emptied of [false, true]) {
    if (emptied) {
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
    }
    await nav.getByRole("link", { name: "Ligues" }).click();
    await expect(page).toHaveURL(/\/ligues$/);
    await nav.getByRole("link", { name: "Accueil" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(card).toHaveCount(0);
  }
});

test("a visitor whose browser gives no storage still reads the install page", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("denied", "SecurityError");
        },
      });
    }
  });
  await page.goto("/installer");

  await expect(
    page.getByRole("heading", { level: 1, name: messages.install.page.title }),
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
});

test("an install dialog that fails leaves the written steps, not a dead button", async ({
  page,
}) => {
  await page.goto("/installer");
  await page.evaluate(() => {
    window.dispatchEvent(
      Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => Promise.reject(new Error("refused")),
      }),
    );
  });
  await page.getByRole("button", { name: messages.install.page.prompt.install }).click();

  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
});

test.describe("in Instagram's browser", () => {
  test.use({ userAgent: `${IPHONE} Instagram 357.0.0.25.101` });

  test("a refused clipboard shows the address to copy by hand", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
    });
    await page.goto("/installer");
    await page.getByRole("button", { name: messages.install.page.inApp.copy }).click();

    await expect(
      page.getByRole("status").filter({ hasText: messages.install.page.inApp.copyFailed }),
    ).toContainText("/installer");
  });
});
