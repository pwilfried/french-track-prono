import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The tests of the rehearsal tools (rehearsal/, #2928): `npm run rehearsal:test`, by hand, against
// the local Supabase. Never in the CI of a PR, which only takes the files of vitest.config.mts.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", testTimeout: 20000, include: ["rehearsal/**/*.test.ts"] },
});
