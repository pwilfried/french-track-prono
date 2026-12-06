import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getProfile } from "@/application/get-profile";
import { getMySuggestions } from "@/application/suggestions";
import { SuggestionForm } from "@/components/suggestions/suggestion-form";
import { safeRedirectPath } from "@/domain/redirect";
import { createSupabaseSuggestionRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { getCurrentUser, getSessionClient, getSessionProfiles } from "../../session";
import { sendSuggestionAction } from "./actions";

const text = messages.suggestions;
const SETTINGS = "/profil/reglages";

export const metadata: Metadata = { title: text.title };

/**
 * « 💡 Une idée pour l'app ? » (#1349). `depuis` is the page the player came from: « Retour » leads
 * back to it, and it fills « Page concernée » (from the settings, nothing to fill).
 */
export default async function SuggestionPage({
  searchParams,
}: {
  searchParams: Promise<{ depuis?: string }>;
}) {
  const from = safeRedirectPath((await searchParams).depuis, SETTINGS);
  const self = `/profil/idee?${new URLSearchParams({ depuis: from })}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(self)}`);
  const profile = await getProfile({ profiles: await getSessionProfiles() }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent(self)}`);
  const mine = await readOr(
    "suggestion page",
    getMySuggestions({
      suggestions: createSupabaseSuggestionRepository(await getSessionClient()),
    }).execute({ userId: user.userId, now: new Date() }),
    null,
  );
  const fromSettings = from === SETTINGS;

  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-6">
      <Link
        href={from}
        className="inline-flex min-h-11 items-center self-start font-semibold text-primary"
      >
        {fromSettings ? text.backToSettings : text.back}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-extrabold uppercase leading-tight">
          {text.title}
        </h1>
        <p className="text-muted-foreground">{text.intro}</p>
      </div>
      <SuggestionForm
        send={sendSuggestionAction}
        initialPage={fromSettings ? "" : from}
        mineCount={mine?.suggestions.length ?? 0}
        limitReached={mine?.remainingToday === 0}
      />
    </main>
  );
}
