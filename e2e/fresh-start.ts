import { readFileSync } from "node:fs";
import { join } from "node:path";

import { onPreprod, sql } from "../src/infra/contract/database";

/**
 * Global set-up (#1361): the suite starts from the same state at every pass.
 *
 * On pre-production, whose database is never reset, what an earlier pass left goes first
 * (ci/preprod/cleanup-e2e.sql, as at the end of each pass): a pass cancelled before its teardown
 * must not change the next one, nor stay in front of the players. Nothing here can belong to a
 * pass under way: the passes take turns (the `preprod` concurrency group of preprod.yml). The SQL
 * goes to the pre-production project only (preprodProjectRef): never to production.
 *
 * Everywhere, the global states the tests rely on are put back: every joker active, as the
 * migrations make them (« Transfert express » switched off in the back-office of pre-production
 * failed #1334).
 */
export default function freshStart(): void {
  if (onPreprod()) sql(readFileSync(join(__dirname, "../ci/preprod/cleanup-e2e.sql"), "utf8"));
  sql(`update jokers set active = true where not active`);
}
