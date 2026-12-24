"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  createExpressEvening,
  type ExpressEveningInput,
  publishExpressEvening,
  saveExpressEvening,
} from "@/application/manager-express-admin";
import { createSupabaseExpressEveningRepository } from "@/infra";

import { adminOnly } from "../../guard";

export type ExpressCreateState = { error?: ErrorCode };

/** A new evening on the chosen competition, then its page. */
export async function createExpressEveningAction(
  _: ExpressCreateState,
  data: FormData,
): Promise<ExpressCreateState> {
  const { client } = await adminOnly();
  let id: string;
  try {
    ({ id } = await createExpressEvening({
      evenings: createSupabaseExpressEveningRepository(client),
    }).execute(String(data.get("competition") ?? "")));
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/manager/express");
  redirect(`/admin/manager/express/${id}`);
}

export type ExpressSaveState = { error?: ErrorCode; saved?: boolean; lockAt?: string };

/** The evening's form as sent: its settings, then its events with their prices (JSON). */
function parseInput(data: FormData): ExpressEveningInput | null {
  try {
    const events = JSON.parse(String(data.get("events") ?? "[]")) as unknown;
    if (!Array.isArray(events)) return null;
    return {
      budget: Number(data.get("budget")),
      eventCount: Number(data.get("eventCount")),
      events: events.map((e: { eventId?: unknown; prices?: unknown }) => ({
        eventId: String(e.eventId),
        prices: (Array.isArray(e.prices) ? e.prices : []).map(
          (p: { athleteId?: unknown; price?: unknown }) => ({
            athleteId: String(p.athleteId),
            price: Number(p.price),
          }),
        ),
      })),
    };
  } catch {
    return null;
  }
}

/** Saves the draft; with « Publier la soirée », publishes it right after. */
export async function saveExpressEveningAction(
  _: ExpressSaveState,
  data: FormData,
): Promise<ExpressSaveState> {
  const { client } = await adminOnly();
  const id = String(data.get("id") ?? "");
  const input = parseInput(data);
  if (!input) return { error: "EXPRESS_INVALID" };
  const evenings = createSupabaseExpressEveningRepository(client);
  try {
    await saveExpressEvening({ evenings }).execute(id, input);
    revalidatePath(`/admin/manager/express/${id}`);
    if (data.get("intent") !== "publish") return { saved: true };
    const { lockAt } = await publishExpressEvening({ evenings }).execute(id, new Date());
    revalidatePath("/admin/manager/express");
    return { lockAt };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}
