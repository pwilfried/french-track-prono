import type { Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { sql } from "../src/infra/contract/database";

/** A new invented player: e-mail on example.test, short pseudo. */
export function newPlayer(tag: string) {
  // Pre-production keeps the players of earlier runs: 100 draws per 16 minutes collided (#1058),
  // and the 16-minute wrap-around still collided (#1243). The full clock in base 36 never wraps.
  const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, "0")}`;
  return { email: `e2e-${tag}-${id}@example.test`, pseudo: `E2E ${tag} ${id}`.slice(0, 24) };
}

/**
 * Signs a new player up from the sign-in page (already open, e.g. after a redirect), without any
 * e-mail (#793): the account is made confirmed by the Auth admin API, then signed in through the
 * e-mail link (see openSignInLink). Then the profile. Ends on the page the sign-in was asked from.
 * Only « a visitor taps « Faire mon premier prono »… » (sign-up.spec.ts) and the typed code of
 * install-attacks.spec.ts go through « Recevoir mon code ». The welcome tour that follows the profile (#1340) is skipped with « Passer », unless
 * `keepTour` leaves the page on it.
 */
export async function signUp(
  page: Page,
  player: { email: string; pseudo: string },
  { keepTour = false }: { keepTour?: boolean } = {},
) {
  const { error } = await adminClient().auth.admin.createUser({
    email: player.email,
    email_confirm: true,
  });
  if (error) throw new Error(`could not create ${player.email}: ${error.message}`);
  await openSignInLink(page, player.email);
  await page.waitForURL(/\/bienvenue/);
  await page.getByLabel("Ton pseudo").fill(player.pseudo);
  // The bib drawn at random by the welcome page is kept as is.
  await page.getByRole("checkbox", { name: /15 ans/ }).check();
  await page.getByRole("checkbox", { name: /j'accepte les conditions/ }).check();
  await page.getByRole("button", { name: "C'est parti : mon premier prono" }).click();
  // The profile exists once the welcome page is left: tests may then change it in SQL.
  await page.waitForURL(/\/visite\?/);
  if (keepTour) return;
  await page.getByRole("button", { name: "Passer la visite" }).click();
  await page.waitForURL((url) => url.pathname !== "/visite");
}

/** A new player signed in from an empty browser, left on the home. */
export async function newSignedInPlayer(page: Page, tag: string) {
  const player = newPlayer(tag);
  await page.goto("/connexion");
  await signUp(page, player);
  return player;
}

/** Signs an existing player in again from the sign-in page (already open), without any e-mail. */
export async function signIn(page: Page, email: string) {
  await openSignInLink(page, email);
}

/**
 * Opens the link the sign-in e-mail would carry (/auth/callback, the `next` of the sign-in page
 * kept), made by the Auth admin API: generateLink sends nothing. The app turns it into a session
 * as for a real player; a player without profile is then sent to /bienvenue.
 */
async function openSignInLink(page: Page, email: string) {
  // The sign-in page may still be on its way (a click, or a redirect from a guarded page): its
  // `next` is only known once its form is shown.
  await page.waitForURL(/\/connexion/);
  await page.getByLabel("Ton e-mail").waitFor();
  const next = new URL(page.url()).searchParams.get("next") ?? "/";
  await page.goto((await signInMail(email, next)).link);
}

/** What the sign-in e-mail of an existing account would carry, without sending it: link and code. */
export async function signInMail(email: string, next = "/") {
  const { data, error } = await adminClient().auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) {
    throw new Error(`no sign-in link for ${email}: ${error?.message}`);
  }
  const query = new URLSearchParams({ token_hash: data.properties.hashed_token, next });
  return { link: `/auth/callback?${query}`, code: data.properties.email_otp };
}

let admin: SupabaseClient | undefined;

/**
 * Auth admin client of the test runner (local Supabase, or pre-production in its workflows). The
 * service_role key stays in the runner's environment: it never reaches the browser under test.
 */
function adminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (#793)");
  }
  admin ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/**
 * Adds an invented friend, without points, to a league (SQL): a league shows its ranking once its
 * creator is no longer alone (#552). Returns the friend's e-mail, to delete them afterwards.
 */
export function addFriendTo(leagueUrl: string, tag: string) {
  const leagueId = leagueUrl.split("/").pop()!;
  const email = `e2e-friend-${tag}@example.test`;
  sql(`with u as (
      insert into auth.users (id, email) values (gen_random_uuid(), '${email}') returning id
    ), p as (
      insert into profiles (id, pseudo, age_confirmed_at)
      select id, 'Ami ${tag}'::text, now() from u returning id
    )
    insert into league_members (league_id, user_id) select '${leagueId}', id from p`);
  return email;
}

/**
 * Puts a player in a league of his own counting the competition (SQL, for the tests that are not
 * about leagues): a player predicts only from such a league (#311).
 */
export function joinLeagueFor(email: string, competitionSlug: string) {
  sql(`with u as (select id from auth.users where email = '${email}'),
    l as (insert into leagues (name, owner_id) select 'Ligue E2E', id from u returning id, owner_id),
    m as (insert into league_members (league_id, user_id, role) select id, owner_id, 'owner' from l)
    insert into league_competitions (league_id, competition_id)
    select l.id, c.id from l, competitions c where c.slug = '${competitionSlug}'`);
}

/**
 * Adds the scored predictions of a competition to the leagues of their players that count it
 * (SQL), as each player would from the sheet after a save (#1068): only then do they count in
 * a league. `competitionSlug` may hold `%` (SQL like).
 */
export function countInLeagues(competitionSlug: string) {
  sql(`insert into league_predictions (league_id, user_id, event_id)
    select lm.league_id, s.user_id, s.event_id
    from score_events s
    join competitions c on c.id = s.competition_id and c.slug like '${competitionSlug}'
    join league_members lm on lm.user_id = s.user_id
    join league_competitions lc on lc.league_id = lm.league_id
                               and lc.competition_id = s.competition_id
    where s.event_id is not null
    on conflict do nothing`);
}

/**
 * Closes « Ajouter ce prono à mes ligues » with « Plus tard » (#1068): a player in a league of
 * the competition sees it after a save; the podium still counts in the general ranking.
 */
export async function skipLeagueSheet(page: Page) {
  const sheet = page.getByRole("dialog", { name: "Ajouter ce prono à mes ligues" });
  await sheet.getByRole("button", { name: "Plus tard" }).click();
  await sheet.waitFor({ state: "hidden" });
}

/**
 * Marks every animal as already announced to the player (SQL), for the tests that are not about
 * that: once they scored, the profile opens on « … est à toi » until it is closed (#2586).
 */
export function skipAnimalUnlock(email: string) {
  sql(`insert into player_details (profile_id, seen_animals)
    select id, array['guepard', 'impala', 'kangourou', 'chat', 'ours', 'renard']
    from auth.users where email = '${email}'
    on conflict (profile_id) do update set seen_animals = excluded.seen_animals`);
}
