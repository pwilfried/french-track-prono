// The Supabase client of a scheduled script (trophies #1134, Wikidata #1193), carrying the
// service_role key of the project, and the TypeScript of the app loaded through Vite, as by the
// tests. The key is SUPABASE_SERVICE_ROLE_KEY when set, otherwise read from the Supabase
// Management API with the secrets of the migrations (SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF).
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";
import { runnerImport } from "vite";

const { SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } =
  process.env;

/** The service_role key of the project, from the Management API. */
async function serviceKey() {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${SUPABASE_PROJECT_REF}/api-keys?reveal=true`,
    { headers: { Authorization: `Bearer ${SUPABASE_ACCESS_TOKEN}` } },
  );
  if (!response.ok)
    throw new Error(`Management API answered ${response.status}: ${await response.text()}`);
  const keys = await response.json();
  const key =
    keys.find((k) => k.name === "service_role")?.api_key ??
    keys.find((k) => k.type === "secret")?.api_key;
  if (!key) throw new Error("the project has no service_role key");
  return key;
}

/** The client, or null when no Supabase project is configured. */
export async function serviceClient() {
  const url =
    SUPABASE_URL || (SUPABASE_PROJECT_REF && `https://${SUPABASE_PROJECT_REF}.supabase.co`);
  if (!url || (!SUPABASE_SERVICE_ROLE_KEY && !SUPABASE_ACCESS_TOKEN)) return null;
  const key = SUPABASE_SERVICE_ROLE_KEY || (await serviceKey());
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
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
