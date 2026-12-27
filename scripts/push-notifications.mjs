// #203: sends the push notifications due, by hand (the Edge Function `push-notifications`, run
// every minute by pg_cron, does it in production: #502). Same sending as the function
// (supabase/functions/_shared/push.mjs); talks to the production database through the Supabase
// Management API (same secrets as the migrations). Without the VAPID keys nothing is sent.
import webpush from "web-push";
import { sendDue, sendTest } from "../supabase/functions/_shared/push.mjs";
import { jobRunSql } from "./job-run.mjs";

const {
  SUPABASE_ACCESS_TOKEN,
  SUPABASE_PROJECT_REF,
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  PUSH_TEST_EMAIL,
} = process.env;

async function query(sql) {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${SUPABASE_PROJECT_REF}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SUPABASE_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: sql }),
    },
  );
  if (!response.ok)
    throw new Error(`database answered ${response.status}: ${await response.text()}`);
  return response.json();
}

const literal = (value) => `'${JSON.stringify(value).replaceAll("'", "''")}'`;

async function main() {
  if (!SUPABASE_ACCESS_TOKEN || !SUPABASE_PROJECT_REF || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.log("No database or no VAPID keys: nothing to send.");
    return;
  }
  webpush.setVapidDetails("https://www.frenchtrackprono.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  // #977: one test notification to every device of one account, then stop.
  if (PUSH_TEST_EMAIL) {
    const email = `'${PUSH_TEST_EMAIL.toLowerCase().replaceAll("'", "''")}'`;
    const devices = await query(
      `select s.endpoint, s.p256dh, s.auth from push_subscriptions s
         join auth.users u on u.id = s.user_id where lower(u.email) = ${email}`,
    );
    if (!devices.length) {
      console.log(
        "::warning::Aucun appareil abonné pour ce compte : active les notifications dans ton profil.",
      );
      process.exitCode = 1;
      return;
    }
    // #1277: the Manager examples open the account's latest Manager league, not an invented one.
    const [mine = null] = await query(
      `select l.id as league_id, l.name as league_name, f.round, f.home_id,
         (select c.slug from manager_matchdays md join competitions c on c.id = md.competition_id
           where md.league_id = l.id order by md.round limit 1) as competition_slug,
         (select max(r.round) from manager_rounds r where r.league_id = l.id) as mercato_round
       from manager_members m
       join auth.users u on u.id = m.user_id
       join manager_leagues l on l.id = m.league_id
       left join lateral (select x.round, x.home_id from manager_fixtures x
                          where x.league_id = l.id and m.user_id in (x.home_id, x.away_id)
                          order by x.round limit 1) f on true
       where lower(u.email) = ${email}
       order by m.joined_at desc limit 1`,
    );
    const report = await sendTest(
      devices,
      (device, payload, options) => webpush.sendNotification(device, payload, options),
      mine,
    );
    console.log(
      `Test : ${report.sent} notification(s) envoyée(s) sur ${devices.length} appareil(s), ${report.forgotten.length} appareil(s) désabonné(s).`,
    );
    if (report.forgotten.length)
      await query(
        `select private.push_forget(array(select jsonb_array_elements_text(${literal(report.forgotten)}::jsonb)))`,
      );
    if (report.failed || !report.sent) process.exitCode = 1;
    return;
  }

  // #1294: the run is written in job_runs, as the Edge Function writes its own.
  const startedAt = new Date();
  const report = await sendDue(
    {
      due: () => query("select * from private.reminder_due()"),
      markSent: (sent) => query(`select private.reminder_mark_sent(${literal(sent)}::jsonb)`),
      programDue: () => query("select * from private.program_due()"),
      markProgramSent: (sent) => query(`select private.program_mark_sent(${literal(sent)}::jsonb)`),
      saveOpenTokens: (tokens) =>
        query(`select private.admin_push_save_tokens(${literal(tokens)}::jsonb)`),
      markAdminPushFailed: (failed) =>
        query(`select private.admin_push_failed(${literal(failed)}::jsonb)`),
      forget: (endpoints) =>
        query(
          `select private.push_forget(array(select jsonb_array_elements_text(${literal(endpoints)}::jsonb)))`,
        ),
    },
    (device, payload, options) => webpush.sendNotification(device, payload, options),
  );
  console.log(
    `${report.sent} notification(s) envoyée(s), ${report.forgotten} appareil(s) oublié(s).`,
  );
  await query(
    jobRunSql({
      job: "push-notifications",
      startedAt,
      result: "ok",
      done: report.sent,
      failed: report.failed,
    }),
  );
  // A failed send makes the run fail: GitHub e-mails the owner (#195).
  if (report.failed) process.exitCode = 1;
}

await main();
