import { readFileSync } from "node:fs";
import { join } from "node:path";

import { onPreprod, sql } from "../src/infra/contract/database";
import { clearTimings } from "./timings";

/**
 * Global set-up (#1361): the suite starts from the same state at every pass.
 *
 * On pre-production, whose database is never reset, what an earlier pass left goes first
 * (ci/preprod/cleanup-e2e.sql, as at the end of each pass): a pass cancelled before its teardown
 * must not change the next one, nor stay in front of the players. Nothing here can belong to a
 * pass under way: the passes take turns (the `preprod` concurrency group of preprod.yml). The SQL
 * goes to the pre-production project only (preprodProjectRef): never to production.
 *
 * No global setting of the back-office is changed: a joker switched off stays off, each test gives
 * its league its own cards (giveEveryJoker, src/infra/contract/database.ts; « Transfert express »
 * switched off on pre-production failed #1334).
 */
export default function freshStart(): void {
  clearTimings();
  if (onPreprod()) sql(readFileSync(join(__dirname, "../ci/preprod/cleanup-e2e.sql"), "utf8"));
}
