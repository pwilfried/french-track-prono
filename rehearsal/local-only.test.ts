import { expect, it } from "vitest";

import { LOCAL, assertLocal } from "./local-only";

it("accepts the local addresses, and none given", () => {
  expect(() => assertLocal({})).not.toThrow();
  expect(() =>
    assertLocal({
      NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
      SUPABASE_DB_URL: LOCAL.database,
      E2E_BASE_URL: "http://localhost:3000/",
    }),
  ).not.toThrow();
});

it.each([
  ["E2E_BASE_URL", "https://french-track-preprod.vercel.app"],
  ["NEXT_PUBLIC_SUPABASE_URL", "https://abcdefgh.supabase.co"],
  ["SUPABASE_URL", "http://127.0.0.1.example.com:54321"],
  ["SUPABASE_DB_URL", "postgresql://postgres:x@db.example.com:5432/postgres"],
  ["SUPABASE_DB_URL", "postgresql://postgres:x@127.0.0.1:6543/postgres"],
  ["SUPABASE_DB_URL", "postgresql://postgres:x@127.0.0.1:54322,db.example.com:5432/postgres"],
  ["DATABASE_URL", "postgresql://postgres@127.0.0.1:54322/postgres?host=db.example.com"],
  ["SUPABASE_MAILBOX_URL", "not an address"],
  ["PGHOSTADDR", "192.0.2.1"],
])("refuses %s=%s", (name, address) => {
  expect(() => assertLocal({ [name]: address })).toThrow(name);
});
