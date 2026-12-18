import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { messages } from "@/app/messages.fr";

// Decision of the owner (18 Dec 2026): no « · » separator on a player screen. The back-office is out.
const SEPARATOR = / · |^·|·$/m;

const ROOT = join(__dirname, "..");
const ADMIN_MESSAGES =
  /^(admin|startList|performances|import)/; /* sections only the back-office reads */

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return entry === "admin" ? [] : sources(path);
    return /\.tsx?$/.test(entry) && !/\.(stories|test)\./.test(entry) ? [path] : [];
  });
}

const code = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

const files = [...sources(join(ROOT, "components")), ...sources(join(ROOT, "app"))].filter(
  (file) => !/admin|messages\.fr/.test(file.slice(ROOT.length)),
);

describe("the player screens", () => {
  it("writes its messages without a separator dot", () => {
    const texts = Object.entries(messages)
      .filter(([key]) => !ADMIN_MESSAGES.test(key))
      .map(([key, value]) => [
        key,
        JSON.stringify(value, (_, v) => (typeof v === "function" ? v.toString() : v)),
      ])
      .filter(([, text]) => SEPARATOR.test(text as string))
      .map(([key]) => key);
    expect(texts).toEqual([]);
  });

  it.each(files.map((file) => [file.slice(ROOT.length + 1), file]))(
    "draws %s without a separator dot",
    (_, file) => {
      expect(code(file)).not.toMatch(SEPARATOR);
    },
  );
});
