import { NextResponse, type NextRequest } from "next/server";

import { lookUpPendingConsents } from "@/application/consents";
import { lookUpProfile } from "@/application/get-profile";
import { requiresConsent } from "@/domain/consent";
import { requiresProfile } from "@/domain/profile-gate";
import {
  createSessionClient,
  createSupabaseConsentRepository,
  createSupabaseProfileRepository,
  readCurrentUser,
} from "@/infra";

import { canonicalUrl } from "./app/canonical-host";
import { forwardedHeaders, type ProxiedSession } from "./app/proxied-session";

/**
 * Refreshes the session cookie on every page request, so the visitor stays signed in, and hands
 * the page the user it checked (#1021): the page does not ask the auth server again.
 */
export async function proxy(request: NextRequest) {
  // #1145: the production Vercel address goes to the site address, where the captcha works.
  const canonical = canonicalUrl(
    request.nextUrl,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_ENV,
  );
  if (canonical) return NextResponse.redirect(canonical, 308);

  let response = NextResponse.next({ request });
  const client = createSessionClient({
    getAll: () => request.cookies.getAll(),
    setAll: (cookies) => {
      for (const { name, value } of cookies) request.cookies.set(name, value);
      response = NextResponse.next({ request });
      for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
    },
  });
  const user = await readCurrentUser(client);

  // A signed-in player without profile must create one before using the app, and a player must
  // have accepted the texts in force (#1341).
  const { pathname, search } = request.nextUrl;
  const redirectTo = (target: URL) => {
    // Never kept by the browser: replayed by the back button once the profile is made or the texts
    // accepted, it would loop with the page it leads to (#3041).
    const redirect = NextResponse.redirect(target, {
      headers: { "Cache-Control": "private, no-store" },
    });
    // Keep the refreshed session cookies on the redirect.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };
  const session: ProxiedSession = { user };
  if (user && requiresProfile(pathname)) {
    // If the profile or the consents cannot be read, let the page load rather than block everyone.
    // Both are read at once: the consents cost no extra wait (#1341).
    const [profile, pending] = await Promise.all([
      lookUpProfile({ profiles: createSupabaseProfileRepository(client) }).execute({
        userId: user.userId,
      }),
      requiresConsent(pathname)
        ? lookUpPendingConsents({ consents: createSupabaseConsentRepository(client) }).execute({
            userId: user.userId,
          })
        : [],
    ]);
    if (profile === null) {
      const target = new URL("/bienvenue", request.url);
      target.searchParams.set("next", pathname + search);
      return redirectTo(target);
    }
    // A text changed since the player accepted it (or they joined before the consents): they
    // accept the versions in force before playing on.
    if (pending !== "unavailable" && pending.length > 0) {
      const target = new URL("/nouvelles-regles", request.url);
      target.searchParams.set("next", pathname + search);
      return redirectTo(target);
    }
    if (profile !== "unavailable") session.profile = profile;
  }
  // Built last: the session cookies may have been refreshed above.
  const refreshed = response;
  response = NextResponse.next({
    request: { headers: forwardedHeaders(request.headers, request.method, session) },
  });
  for (const cookie of refreshed.cookies.getAll()) response.cookies.set(cookie);
  // Tells the service worker whether this page may be kept for offline use (visitors only).
  response.headers.set("x-ftp-viewer", user ? "player" : "visitor");
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/|brand/|sw.js|offline.html|monitoring).*)",
  ],
};
