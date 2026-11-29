// The Supabase client of a scheduled script (trophies #1134, Wikidata #1193), carrying the
// service_role key of the project, and the TypeScript of the app loaded through Vite, as by the
// tests. The key is SUPABASE_SERVICE_ROLE_KEY, a secret of the GitHub environment; the project is
// SUPABASE_URL or SUPABASE_PROJECT_REF (#1269: no more reading the key through the Management API).
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";
import { runnerImport } from "vite";

const { SUPABASE_PROJECT_REF, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

/** The client, or null when no Supabase project is configured. */
export function serviceClient() {
  const url =
    SUPABASE_URL || (SUPABASE_PROJECT_REF && `https://${SUPABASE_PROJECT_REF}.supabase.co`);
  if (!url || !SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(url, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A TypeScript module of the repository (path from its root), with the "@" alias of the app. */
export async function importTs(path) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const { module } = await runnerImport(`${root}${path}`, {
    configFile: false,
    root,
    logLevel: "error",
    resolve: { alias: { "@": `${root}src` } },
  });
  return module;
}
