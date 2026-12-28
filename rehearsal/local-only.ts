// The rehearsals write in the database and sign players up: only ever on the local, throwaway
// Supabase and on the app this machine serves. Any other address stops the command.

/** The only addresses the tools talk to (supabase/config.toml, playwright.config.ts). */
export const LOCAL = {
  app: "http://localhost:3000",
  api: "http://127.0.0.1:54321",
  database: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  mailbox: "http://127.0.0.1:54324",
} as const;

/** The variables that send the app, the e2e helpers or psql somewhere, and where they may point. */
const ADDRESSES: Record<string, string> = {
  E2E_BASE_URL: LOCAL.app,
  PUBLIC_CACHE_FLUSH_URL: LOCAL.app,
  NEXT_PUBLIC_SUPABASE_URL: LOCAL.api,
  SUPABASE_URL: LOCAL.api,
  SUPABASE_DB_URL: LOCAL.database,
  DATABASE_URL: LOCAL.database,
  SUPABASE_MAILBOX_URL: LOCAL.mailbox,
};

/** Host and port, "localhost" and "127.0.0.1" being the same machine; null for no address at all. */
function place(address: string): string | null {
  try {
    const { hostname, port, search } = new URL(address);
    // libpq takes a host in the query string too: "postgresql:///postgres?host=db.example.com".
    if (search) return null;
    return `${hostname === "localhost" ? "127.0.0.1" : hostname}:${port}`;
  } catch {
    return null;
  }
}

/** Throws when the environment points anywhere but to the local base and app. */
export function assertLocal(env: Record<string, string | undefined>): void {
  // libpq would follow these whatever the address says.
  for (const name of ["PGHOSTADDR", "PGSERVICE"]) {
    if (env[name]) throw new Error(`${name} may send psql elsewhere: unset it.`);
  }
  for (const [name, local] of Object.entries(ADDRESSES)) {
    const given = env[name];
    if (!given || place(given) === place(local)) continue;
    throw new Error(
      `${name} is not the local ${name.includes("DB") || name.startsWith("DATABASE") ? "database" : "address"} (${local}): the rehearsals only run on the local base. Unset it.`,
    );
  }
}
