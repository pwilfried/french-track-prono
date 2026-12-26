import {
  checkPush,
  isPushOpenToken,
  type PushAudience,
  type PushHistoryEntry,
  type PushInput,
  type PushState,
  type PushTarget,
  type PushTargetChoices,
} from "@/domain/admin-push";

import { UseCaseError } from "./errors";

/**
 * Port: the free push notifications of the admin (#1330). Real adapter = Supabase (the admin_
 * functions check the admin, the daily limit and the 10 second delay), fake = in memory.
 */
export interface AdminPushRepository {
  state(): Promise<PushState | "not_admin">;
  targets(): Promise<PushTargetChoices | "not_admin">;
  audience(target: PushTarget): Promise<PushAudience | "not_admin">;
  /** Plans a send; a test goes at once to the admin's own devices. Returns its id. */
  schedule(input: PushInput, test: boolean): Promise<string | "not_admin" | "limit_reached">;
  /** False when it is too late (already sent or cancelled). */
  cancel(id: string): Promise<boolean | "not_admin">;
  /** Sends at once a send still waiting. False when it already left. */
  sendNow(id: string): Promise<boolean | "not_admin">;
  history(limit: number): Promise<PushHistoryEntry[] | "not_admin">;
}

/** Port: a device reports that it opened a notification, without identity (#2106). */
export interface PushOpenRepository {
  /** Counts the opening once; an unknown, used or expired token counts nothing, silently. */
  record(token: string): Promise<void>;
}

const orDenied = <T>(result: T | "not_admin"): T => {
  if (result === "not_admin") throw new UseCaseError("NOT_ADMIN");
  return result;
};

export function getPushState(ports: { push: AdminPushRepository }) {
  return {
    async execute(input: { history: number }) {
      const [state, history, targets] = await Promise.all([
        ports.push.state(),
        ports.push.history(input.history),
        ports.push.targets(),
      ]);
      return { state: orDenied(state), history: orDenied(history), targets: orDenied(targets) };
    },
  };
}

export function getPushAudience(ports: { push: AdminPushRepository }) {
  return { execute: async (target: PushTarget) => orDenied(await ports.push.audience(target)) };
}

/** Plans a send after checking the text: it leaves 10 seconds later unless cancelled. */
export function schedulePush(ports: { push: AdminPushRepository }) {
  return {
    async execute(input: {
      title: string;
      message: string;
      link: string;
      target: PushTarget;
      test: boolean;
    }): Promise<string> {
      const checked = checkPush(input);
      if (!checked) throw new UseCaseError("PUSH_INVALID");
      const id = orDenied(await ports.push.schedule(checked, input.test));
      if (id === "limit_reached") throw new UseCaseError("PUSH_LIMIT");
      return id;
    },
  };
}

export function cancelPush(ports: { push: AdminPushRepository }) {
  return {
    async execute(id: string) {
      if (!orDenied(await ports.push.cancel(id))) throw new UseCaseError("PUSH_TOO_LATE");
    },
  };
}

export function sendPushNow(ports: { push: AdminPushRepository }) {
  return {
    async execute(id: string) {
      if (!orDenied(await ports.push.sendNow(id))) throw new UseCaseError("PUSH_TOO_LATE");
    },
  };
}

/** Counts an opened notification from the token its device received (#2106). */
export function recordPushOpen(ports: { opens: PushOpenRepository }) {
  return {
    async execute(token: string) {
      if (isPushOpenToken(token)) await ports.opens.record(token);
    },
  };
}
