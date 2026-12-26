// #502: sends the push notifications due. Called every minute by pg_cron
// (supabase/migrations/20261111180000_push_cron.sql) with the secret it reads from Vault; anyone
// else gets a 401. Secrets of the function (set by the migrations workflow at each tag):
// PUSH_CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and SENTRY_DSN if set (#527: a failed
// run is reported to Sentry; without it, nothing is). SUPABASE_DB_URL is given by Supabase.
// Each run that sent, forgot or failed something, and each crashed run, is written in job_runs
// (#1294): the « Notifications » line of the back-office dashboard counts them over 7 days.
// Deno code: excluded from the app's typecheck (tsconfig.json).
import webpush from "npm:web-push@3.6.7";
import postgres from "npm:postgres@3.4.5";
import { sendDue } from "../_shared/push.mjs";
import { reportPushFailure } from "../_shared/sentry.mjs";

const env = (name: string) => Deno.env.get(name) ?? "";

/** Compares the secrets without leaking how much of them matches. */
function sameSecret(given: string, expected: string) {
  if (!expected || given.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < given.length; i += 1)
    difference |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

Deno.serve(async (request) => {
  if (!sameSecret(request.headers.get("x-push-secret") ?? "", env("PUSH_CRON_SECRET")))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!env("VAPID_PUBLIC_KEY") || !env("VAPID_PRIVATE_KEY"))
    return Response.json({ error: "no_vapid_keys" }, { status: 503 });
  webpush.setVapidDetails(
    "https://www.frenchtrackprono.com",
    env("VAPID_PUBLIC_KEY"),
    env("VAPID_PRIVATE_KEY"),
  );

  // Two connections: the run's transaction, and the open tokens saved outside it.
  const sql = postgres(env("SUPABASE_DB_URL"), { max: 2, prepare: false });
  const startedAt = new Date();
  /** A failed write of the run is logged, never fatal: the sends are done. */
  const record = async (result: "ok" | "failed", done: number, failed: number, summary: string | null) => {
    try {
      await sql`insert into job_runs (job, started_at, result, done, failed, summary)
                values ('push-notifications', ${startedAt}, ${result}, ${done}, ${failed}, ${summary})`;
    } catch (error) {
      console.error(`job run not recorded: ${(error as { code?: string })?.code ?? "error"}`);
    }
  };
  try {
    // One run at a time: if the previous minute's run is still sending, this one does nothing
    // (the lock is released with the transaction, so a crashed run never blocks the next).
    const report = await sql.begin(async (tx) => {
      const [{ locked }] =
        await tx`select pg_try_advisory_xact_lock(hashtext('push-notifications')) as locked`;
      if (!locked) return null;
      return sendDue(
        {
          due: () => tx`select * from private.reminder_due()`,
          markSent: async (sent) => {
            await tx`select private.reminder_mark_sent(${tx.json(sent)}::jsonb)`;
          },
          programDue: () => tx`select * from private.program_due()`,
          markProgramSent: async (sent) => {
            await tx`select private.program_mark_sent(${tx.json(sent)}::jsonb)`;
          },
          // Outside the run's transaction (`sql`, not `tx`): a device can report an opening while
          // the run is still sending, so its token must already be committed (#2106).
          saveOpenTokens: async (tokens) => {
            await sql`select private.admin_push_save_tokens(${sql.json(tokens)}::jsonb)`;
          },
          markAdminPushFailed: async (failed) => {
            await tx`select private.admin_push_failed(${tx.json(failed)}::jsonb)`;
          },
          forget: async (endpoints) => {
            await tx`select private.push_forget(${endpoints}::text[])`;
          },
        },
        (device, payload, options) => webpush.sendNotification(device, payload, options),
      );
    });
    if (!report) return Response.json({ skipped: "already_running" });
    // A run that went through is ok; its failed sends go to the « Notifications » line.
    if (report.sent || report.forgotten || report.failed)
      await record("ok", report.sent, report.failed, null);
    console.log(
      `${report.sent} notification(s) envoyée(s), ${report.forgotten} appareil(s) oublié(s).`,
    );
    // 404 and 410 are expired subscriptions, already forgotten: only the other failures count.
    if (report.failed) await reportPushFailure(env("SENTRY_DSN"), { failures: report.failures });
    return Response.json(report, { status: report.failed ? 500 : 200 });
  } catch (error) {
    await record("failed", 0, 0, (error as { code?: string })?.code ?? "error");
    await reportPushFailure(env("SENTRY_DSN"), { error });
    throw error;
  } finally {
    await sql.end();
  }
});
