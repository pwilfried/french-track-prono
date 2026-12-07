// #1294: a run of a scheduled script, written in `job_runs` for the « Santé de l'app » block of
// the back-office dashboard. With the service_role client (trophies, Wikidata) or as SQL for the
// scripts that talk to the database through the Management API (inactive accounts, push, clubs).
// The summary stays short and technical (an error code): never a player's data.

const clean = (run) => ({
  job: run.job,
  started_at: run.startedAt.toISOString(),
  finished_at: new Date().toISOString(),
  result: run.result,
  done: Math.max(0, Math.round(run.done ?? 0)),
  failed: Math.max(0, Math.round(run.failed ?? 0)),
  summary: run.summary ? String(run.summary).slice(0, 200) : null,
});

/** Writes the run with the service_role client; a failed write is logged, never fatal. */
export async function recordJobRun(client, run) {
  const { error } = await client.from("job_runs").insert(clean(run));
  if (error) console.error(`::warning::job run not recorded: ${error.code ?? error.message}`);
}

const literal = (value) => (value === null ? "null" : `'${String(value).replaceAll("'", "''")}'`);

/** The same run as one SQL statement, finished when the database runs it. */
export function jobRunSql(run) {
  const row = clean(run);
  return `insert into job_runs (job, started_at, finished_at, result, done, failed, summary)
values (${literal(row.job)}, ${literal(row.started_at)}, now(), ${literal(row.result)}, ${row.done}, ${row.failed}, ${literal(row.summary)});`;
}
