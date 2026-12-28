import { mergeConfig } from "vitest/config";

import base from "./vitest.config.mts";

/**
 * The tests of the rehearsal tools (rehearsal/, #2928), run by hand with `npm run rehearsal:test`:
 * never in the CI of a PR, which only takes the files of vitest.config.mts.
 */
export default (env: Parameters<typeof base>[0]) => {
  const config = mergeConfig(base(env), {});
  config.test!.include = ["rehearsal/**/*.test.ts"];
  return config;
};
