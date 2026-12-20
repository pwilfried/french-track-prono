"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { mergeAthlete } from "@/application/athlete-cleanup";
import { MAX_PASSED } from "@/application/athlete-queue";
import { reviewDuplicate } from "@/application/athlete-quality";
import {
  editAthleteDiscipline,
  linkAthleteToWikidata,
  markAthleteAbsentFromWikidata,
  setAthletePrice,
  settleRecordGap,
  unlinkAthleteFromWikidata,
} from "@/application/edit-athlete";
import { UseCaseError } from "@/application/errors";
import { createSupabaseAthleteAdminRepository } from "@/infra";

import { formText } from "../../../form-data";
import { publicDataChanged } from "../../../public-data";
import { adminOnly } from "../../guard";

export const QUEUE_PATH = "/admin/athletes/a-traiter";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OPS = [
  "link",
  "absent",
  "discipline",
  "merge",
  "notDuplicate",
  "price",
  "keep",
  "take",
] as const;
export type QueueOp = (typeof OPS)[number];

/** What "Annuler" takes back: an operation and its arguments, kept in the address. */
const UNDOS = ["unlink", "removeDiscipline", "dropNotDuplicate", "clearPrice", "reopen"] as const;
type UndoOp = (typeof UNDOS)[number];

/** The cards passed, read from the address: bounded, so that a crafted one costs nothing. */
export function parsePassed(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((k) => k.slice(0, 200))
    .filter(Boolean)
    .slice(0, MAX_PASSED);
}

type Client = Awaited<ReturnType<typeof adminOnly>>["client"];

/** Runs one change of a card; `undo` is what "Annuler" will run. Same use cases as the athlete page. */
async function run(op: QueueOp, data: FormData, client: Client): Promise<string[] | null> {
  const repo = createSupabaseAthleteAdminRepository(client);
  const athleteId = formText(data, "athleteId");
  switch (op) {
    case "link":
      await linkAthleteToWikidata({ athletes: repo }).execute({
        athleteId,
        wikidataId: formText(data, "wikidataId"),
      });
      return ["unlink", athleteId];
    case "absent":
      await markAthleteAbsentFromWikidata({ athletes: repo }).execute({ athleteId });
      return ["unlink", athleteId];
    case "discipline": {
      const discipline = formText(data, "discipline");
      await editAthleteDiscipline({ athletes: repo }).execute({
        athleteId,
        discipline,
        action: "main",
      });
      return ["removeDiscipline", athleteId, discipline];
    }
    case "merge": {
      const kept = await mergeAthlete({ athletes: repo }).execute({
        fromId: formText(data, "athleteId"),
        intoId: formText(data, "intoId"),
      });
      revalidatePath(`/athletes/${kept}`);
      return null;
    }
    case "notDuplicate": {
      const aId = formText(data, "aId");
      const bId = formText(data, "bId");
      await reviewDuplicate({ athletes: repo }).execute({ aId, bId });
      return ["dropNotDuplicate", aId, bId];
    }
    case "price":
      await setAthletePrice({ athletes: repo }).execute({
        athleteId,
        price: formText(data, "price"),
      });
      return ["clearPrice", athleteId];
    case "keep":
    case "take": {
      const discipline = formText(data, "discipline");
      const kind = formText(data, "kind");
      await settleRecordGap({ athletes: repo }).execute({
        athleteId,
        discipline,
        kind,
        choice: op,
      });
      return ["reopen", athleteId, discipline, kind];
    }
  }
}

async function undoOne(undo: string[], client: Client) {
  const repo = createSupabaseAthleteAdminRepository(client);
  const [op, athleteId = "", a = "", b = ""] = undo as [UndoOp, ...string[]];
  if (!UNDOS.includes(op)) throw new UseCaseError("ATHLETE_INVALID");
  if (op === "dropNotDuplicate") {
    if (!ID.test(athleteId) || !ID.test(a)) throw new UseCaseError("ATHLETE_INVALID");
    return reviewDuplicate({ athletes: repo }).execute({ aId: athleteId, bId: a, undo: true });
  }
  if (!ID.test(athleteId)) throw new UseCaseError("ATHLETE_INVALID");
  if (op === "unlink") return unlinkAthleteFromWikidata({ athletes: repo }).execute({ athleteId });
  if (op === "removeDiscipline") {
    return editAthleteDiscipline({ athletes: repo }).execute({
      athleteId,
      discipline: a,
      action: "remove",
    });
  }
  if (op === "clearPrice") {
    return setAthletePrice({ athletes: repo }).execute({ athleteId, price: "" });
  }
  return settleRecordGap({ athletes: repo }).execute({
    athleteId,
    discipline: a,
    kind: b,
    choice: "reopen",
  });
}

const count = (raw: string) => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n < 100_000 ? n : 0;
};

/**
 * One tap on a card: validate (`op`), pass (`op=skip`) or undo (`op=undo`). Always comes back to
 * the queue, with the cards passed, how many are done and what "Annuler" takes back.
 */
export async function queueAction(data: FormData) {
  const { client } = await adminOnly();
  const op = formText(data, "op");
  const passed = parsePassed(formText(data, "passed"));
  let done = count(formText(data, "done"));
  const params = new URLSearchParams();
  try {
    if (op === "skip") {
      const key = formText(data, "key").slice(0, 200);
      // A passed card goes behind the others; passing it again puts it last.
      if (key) passed.splice(0, passed.length, ...passed.filter((k) => k !== key), key);
    } else if (op === "undo") {
      await undoOne(formText(data, "undo").split("~"), client);
      done = Math.max(0, done - 1);
      params.set("ok", "undone");
    } else if (OPS.includes(op as QueueOp)) {
      const undo = await run(op as QueueOp, data, client);
      done += 1;
      params.set("ok", op);
      if (undo) params.set("annuler", undo.join("~"));
      publicDataChanged("athlete");
    }
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    params.set("erreur", error.code);
  }
  if (done > 0) params.set("fait", String(done));
  if (passed.length > 0) params.set("passes", passed.slice(-MAX_PASSED).join(","));
  revalidatePath("/admin/athletes");
  redirect(`${QUEUE_PATH}?${params.toString()}`);
}
