import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getMyConsents } from "@/application/consents";
import { getProfile } from "@/application/get-profile";
import { CURRENT_VERSIONS } from "@/domain/consent";
import { safeRedirectPath } from "@/domain/redirect";
import { createSupabaseConsentRepository } from "@/infra";

import { messages } from "../messages.fr";
import { DocCheck } from "@/components/game/icons";
import { PAGE_TITLE, SECTION_TITLE } from "@/components/game/section-title";
import { getCurrentUser, getSessionClient, getSessionProfiles } from "../session";
import { AcceptForm } from "./accept-form";

const text = messages.consent;
const LINK =
  "inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4";

export const metadata: Metadata = { title: text.rulesChanged.title };

/**
 * « Nos règles ont changé » (#1341): a text changed since the player accepted it, or they joined
 * before the consents were kept. They accept the versions in force before playing on (the proxy
 * sends them here), or leave by deleting their account.
 */
export default async function RulesChangedPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const asked = safeRedirectPath((await searchParams).next);
  // Never back here once accepted, which would loop.
  const next = asked.startsWith("/nouvelles-regles") ? "/" : asked;
  const here = `/nouvelles-regles?next=${encodeURIComponent(next)}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(here)}`);
  const profile = await getProfile({ profiles: await getSessionProfiles() }).execute({
    userId: user.userId,
  });
  // A newcomer accepts the texts with their profile.
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent(next)}`);
  const { pending } = await getMyConsents({
    consents: createSupabaseConsentRepository(await getSessionClient()),
  }).execute({ userId: user.userId });
  if (pending.length === 0) redirect(next);

  const versions = [...new Set(pending.map((t) => CURRENT_VERSIONS[t]))].sort();
  const changes = [...new Set(versions.flatMap((v) => text.changes[v] ?? []))];
  const latest = versions[versions.length - 1];

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-8">
        <div className="flex flex-col gap-2">
          <DocCheck aria-hidden="true" className="size-12 text-game-ink" />
          <h1 className={`${PAGE_TITLE} text-4xl`}>{text.rulesChanged.title}</h1>
          <p className="text-game-ink-soft">{text.rulesChanged.intro}</p>
        </div>

        <section
          aria-labelledby="changes-title"
          className="flex flex-col gap-3 rounded-card border border-border bg-card p-4"
        >
          <h2 id="changes-title" className={SECTION_TITLE}>
            {text.rulesChanged.changesTitle(text.versionDate(latest))}
          </h2>
          {changes.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {changes.map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden="true">•</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-x-4">
            <a
              href="/conditions-utilisation"
              target="_blank"
              rel="noopener"
              aria-label={text.opensNewTab(text.termsLink)}
              className={LINK}
            >
              {text.mine.terms}
            </a>
            <a
              href="/confidentialite"
              target="_blank"
              rel="noopener"
              aria-label={text.opensNewTab(text.privacyLink)}
              className={LINK}
            >
              {text.mine.privacy}
            </a>
          </div>
        </section>

        <AcceptForm next={next} />
        <Link
          href="/profil/supprimer"
          className="flex min-h-11 items-center justify-center text-sm text-muted-foreground underline underline-offset-4"
        >
          {text.rulesChanged.refuse}
        </Link>
      </div>
    </main>
  );
}
