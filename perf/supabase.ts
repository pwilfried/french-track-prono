import { preprodProjectRef, sql } from "../src/infra/contract/database";

/**
 * What the pre-production Supabase project says about a run (#1852), all of it read only, through
 * the Management API (SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF, refused on any project but
 * pre-production). Without them, each function answers null and the report says « n/d ».
 */
const API = "https://api.supabase.com/v1/projects";

function canReadProject(): boolean {
  try {
    preprodProjectRef();
    return true;
  } catch {
    return false;
  }
}

async function management(path: string): Promise<unknown> {
  const response = await fetch(`${API}/${process.env.SUPABASE_PROJECT_REF}${path}`, {
    headers: { authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}` },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

/** A time window of one visit, ISO dates. */
export type Window = { start: string; end: string };

/**
 * The requests the project's API gateway logged in a window (edge logs: REST, RPC, Auth, Storage),
 * with the busiest paths, so a page asking the same table again and again (n+1) stands out.
 * The log arrives with a delay: call this a minute after the visits.
 */
export async function requestsIn(
  window: Window,
): Promise<{ count: number; paths: { path: string; n: number }[] } | null> {
  if (!canReadProject()) return null;
  // ClickHouse SQL of the logs endpoint (#1945): one `logs` table filtered by source, request
  // fields flattened in log_attributes. The sandbox refuses table functions (unnest) and count(*).
  const query = `select log_attributes['request.path'] as path, count() as n
    from logs where source = 'edge_logs'
    group by path order by n desc limit 1000`;
  const params = new URLSearchParams({
    sql: query,
    iso_timestamp_start: window.start,
    iso_timestamp_end: window.end,
  });
  try {
    // Supabase removed logs.all (410 since Dec. 2026, #1945).
    const body = (await management(`/analytics/endpoints/logs?${params}`)) as {
      result?: { path: string; n: number }[];
      error?: unknown;
    };
    if (body.error || !body.result) throw new Error(JSON.stringify(body.error));
    const paths = body.result.map((row) => ({ path: row.path, n: Number(row.n) }));
    return { count: paths.reduce((sum, row) => sum + row.n, 0), paths };
  } catch (error) {
    console.warn(`Supabase log not read: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

export type Advice = { name: string; level: string; title: string; detail: string };

/** The performance advisors of the project (unused or missing indexes, slow RLS policies…). */
export async function performanceAdvisors(): Promise<Advice[] | null> {
  if (!canReadProject()) return null;
  try {
    const body = (await management("/advisors/performance")) as { lints?: Advice[] };
    return (body.lints ?? []).map(({ name, level, title, detail }) => ({
      name,
      level,
      title,
      detail,
    }));
  } catch (error) {
    console.warn(`Advisors not read: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

export type SlowQuery = { calls: number; mean_ms: number; total_ms: number; query: string };

/** The queries that cost the database most since its statistics were last reset. */
export function slowestQueries(limit = 15): SlowQuery[] | null {
  if (!canReadProject()) return null;
  try {
    const json = sql(`select coalesce(json_agg(t), '[]'::json) from (
        select calls, round(mean_exec_time::numeric, 1) as mean_ms,
               round(total_exec_time::numeric) as total_ms,
               left(regexp_replace(query, '\\s+', ' ', 'g'), 300) as query
        from pg_stat_statements
        where query not ilike '%pg_stat_statements%'
        order by total_exec_time desc limit ${limit}) t`);
    return JSON.parse(json) as SlowQuery[];
  } catch (error) {
    console.warn(`Slow queries not read: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}
