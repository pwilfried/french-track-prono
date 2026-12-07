import { sql } from "./contract/database";
import { jobRunReaderContract } from "./contract/job-run-reader.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";

import { createInMemoryJobRunStore, createSupabaseJobRunReader } from "./index";

const ago = (hours: number) => new Date(Date.now() - hours * 3600 * 1000).toISOString();

jobRunReaderContract("in-memory fake", async () => {
  const store = createInMemoryJobRunStore();
  return {
    admin: store.reader({ admin: true }),
    fan: store.reader({ admin: false }),
    record: async ({ hoursAgo, ...run }) =>
      store.record({ ...run, startedAt: ago(hoursAgo), finishedAt: ago(hoursAgo) }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  jobRunReaderContract("Supabase (local)", async () => {
    const [admin, fan] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    return {
      admin: createSupabaseJobRunReader(admin.client),
      fan: createSupabaseJobRunReader(fan.client),
      record: async ({ job, hoursAgo, result, done, failed }) => {
        sql(
          `insert into job_runs (job, started_at, finished_at, result, done, failed)
           values ('${job}', now() - interval '${hoursAgo} hours', now() - interval '${hoursAgo} hours',
                   '${result}', ${done}, ${failed})`,
        );
      },
    };
  });
}
