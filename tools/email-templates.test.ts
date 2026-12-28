import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { inactiveEmail, supabaseTemplates } from "../scripts/email-templates.mjs";
import { codeInMessage } from "../src/infra/contract/mailbox";

// The five e-mails of the « Jeu » direction (#2598).

const ROOT = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const SIGN_IN = ["sign_in.html", "first_sign_in.html"];
const inactive = inactiveEmail({ pseudo: "<b>Inventé</b>", site: "https://example.test" });
const all: [string, string][] = [
  ...supabaseTemplates.map(({ file }): [string, string] => [
    file,
    read(`supabase/templates/${file}`),
  ]),
  ["inactive", inactive.html],
];

/** The hidden first line that a mailbox shows after the subject. */
const preview = (html: string) => /data-preview[^>]*>([^<]*)</.exec(html)?.[1] ?? "";

describe("the e-mails", () => {
  it("commits the templates that the script draws", () => {
    for (const { file, html } of supabaseTemplates) {
      expect(read(`supabase/templates/${file}`), file).toBe(html);
    }
  });

  it.each(all)("%s is laid out with tables, without inline SVG or web font", (_name, html) => {
    expect(html).toContain('<table role="presentation"');
    expect(html).not.toMatch(/<svg|<div[^>]*display:\s*flex|@font-face|fonts\.googleapis|<link/);
  });

  it.each(all)("%s shows PNG pictures served by the site, each with its alt", (_name, html) => {
    for (const [image] of html.matchAll(/<img[^>]*>/g)) {
      const path = /src="(?:\{\{ \.SiteURL \}\}|https:\/\/example\.test)(\/[^"]+\.png)"/.exec(
        image,
      )?.[1];
      expect(path, image).toBeDefined();
      expect(existsSync(join(ROOT, "public", path ?? "")), path).toBe(true);
      expect(image).toMatch(/ alt="[^"]*"/);
      expect(image).not.toMatch(/(width|height)="1"/);
    }
  });

  it.each(all)("%s keeps the code out of the preview text", (_name, html) => {
    expect(preview(html)).not.toBe("");
    expect(preview(html)).not.toContain("{{");
  });

  it("keeps the code out of the subjects", () => {
    for (const { subject } of supabaseTemplates) expect(subject).not.toContain("{{");
  });

  it.each([...SIGN_IN, "email_change.html"])("%s gives the code before the button", (file) => {
    const html = read(`supabase/templates/${file}`);
    const code = html.indexOf("{{ .Token }}");
    expect(code).toBeGreaterThan(-1);
    const link = html.indexOf("/auth/callback?token_hash={{ .TokenHash }}&type=email");
    if (SIGN_IN.includes(file)) expect(link).toBeGreaterThan(code);
    else expect(link).toBe(-1);
  });

  it.each([...SIGN_IN, "email_change.html"])("%s lets the test mailbox read the code", (file) => {
    const message = read(`supabase/templates/${file}`).replace("{{ .Token }}", "482913");

    expect(codeInMessage(message)).toBe("482913");
  });

  it.each(all)("%s invites to install the app only when it signs in", (name, html) => {
    expect(html.includes("/installer")).toBe(SIGN_IN.includes(name));
  });

  // A value a player chose (metadata, `redirect_to`) could carry a link or another site (#2599).
  it.each(all)(
    "%s takes from Supabase only the site, the codes and the addresses",
    (_name, html) => {
      const known = [".SiteURL", ".Token", ".TokenHash", ".Email", ".NewEmail"];
      for (const [, value] of html.matchAll(/\{\{\s*(.*?)\s*\}\}/g)) expect(known).toContain(value);
    },
  );

  it.each(all)("%s has no link that leaves the site, but to write to us", (_name, html) => {
    for (const [, href] of html.matchAll(/href="([^"]*)"/g)) {
      expect(href).toMatch(
        /^(\{\{ \.SiteURL \}\}\/|https:\/\/example\.test\/|mailto:frenchtrackprono@gmail\.com$)/,
      );
    }
  });

  it("escapes the nickname in the inactive-account e-mail", () => {
    expect(inactive.html).toContain("&lt;b&gt;Inventé&lt;/b&gt;");
    expect(inactive.html).not.toContain("<b>Inventé");
    expect(inactive.html).toContain('href="https://example.test/connexion"');
  });

  it("gives Supabase the same files and subjects locally and in the setup guide", () => {
    const config = read("supabase/config.toml");
    const setup = read("docs/SETUP.md");
    for (const { file, subject, section } of supabaseTemplates) {
      expect(config).toMatch(
        new RegExp(
          `\\[auth\\.email\\.${section}\\][^\\[]*subject = "${subject}"\\ncontent_path = "\\./supabase/templates/${file}"`,
        ),
      );
      expect(setup).toContain(`| \`supabase/templates/${file}\` | ${subject} |`);
    }
  });
});
