import { readdirSync } from "node:fs";

import { expect, it } from "vitest";

/**
 * Date and hour, then the issue number on 4 digits (#2516): the last 4 are not always a time.
 * The hour is free: migrations already applied go past 23, and cannot be renamed.
 */
const VERSION = /^\d{4}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{6}$/;

// Supabase keys applied migrations by the number before the first « _ » (#514).
it("gives every migration its own version", () => {
  const versions = readdirSync("supabase/migrations").map((file) => file.split("_")[0]);
  const twice = versions.filter((version, index) => versions.indexOf(version) !== index);
  expect(twice).toEqual([]);
});

it("accepts a version made of the date, the hour and the issue number", () => {
  expect("20261225142516").toMatch(VERSION);
  expect("20261225149876").toMatch(VERSION);
  expect("20261225140042").toMatch(VERSION);
});

// Versions sort as numbers: one digit too many or too few breaks the order for good.
it("refuses an issue number that is not on 4 digits", () => {
  expect("2026122514942").not.toMatch(VERSION);
  expect("202612251412516").not.toMatch(VERSION);
});

it("gives every migration a version of that length, starting with a date", () => {
  const wrong = readdirSync("supabase/migrations").filter(
    (file) => !VERSION.test(file.split("_")[0]!),
  );
  expect(wrong).toEqual([]);
});
