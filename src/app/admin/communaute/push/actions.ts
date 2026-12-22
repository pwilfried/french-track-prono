"use server";

import { revalidatePath } from "next/cache";

import { cancelPush, getPushAudience, schedulePush, sendPushNow } from "@/application/admin-push";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { PushAudience, PushTarget } from "@/domain/admin-push";
import { createSupabaseAdminPushRepository } from "@/infra";

import { adminOnly } from "../../guard";

export type PushResult<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode };

async function attempt<T extends object>(run: () => Promise<T>): Promise<PushResult<T>> {
  try {
    const done = await run();
    revalidatePath("/admin/communaute/push");
    return { ok: true, ...done };
  } catch (error) {
    if (error instanceof UseCaseError) return { ok: false, error: error.code };
    throw error;
  }
}

const parseTarget = (kind: string, id: string): PushTarget =>
  kind === "league" || kind === "competition" ? { kind, id } : { kind: "all" };

/** How many players a target touches (read as the admin types, no send). */
export async function pushAudienceAction(
  kind: string,
  id: string,
): Promise<PushResult<{ audience: PushAudience }>> {
  const { client } = await adminOnly();
  return attempt(async () => ({
    audience: await getPushAudience({ push: createSupabaseAdminPushRepository(client) }).execute(
      parseTarget(kind, id),
    ),
  }));
}

/** Plans a send (leaves in 10 seconds) or, with `test`, sends to the admin's own devices. */
export async function schedulePushAction(input: {
  title: string;
  message: string;
  link: string;
  kind: string;
  targetId: string;
  test: boolean;
}): Promise<PushResult<{ id: string }>> {
  const { client } = await adminOnly();
  return attempt(async () => ({
    id: await schedulePush({ push: createSupabaseAdminPushRepository(client) }).execute({
      title: input.title,
      message: input.message,
      link: input.link,
      target: parseTarget(input.kind, input.targetId),
      test: input.test === true,
    }),
  }));
}

export async function cancelPushAction(id: string): Promise<PushResult> {
  const { client } = await adminOnly();
  return attempt(async () => {
    await cancelPush({ push: createSupabaseAdminPushRepository(client) }).execute(id);
    return {};
  });
}

export async function sendPushNowAction(id: string): Promise<PushResult> {
  const { client } = await adminOnly();
  return attempt(async () => {
    await sendPushNow({ push: createSupabaseAdminPushRepository(client) }).execute(id);
    return {};
  });
}
