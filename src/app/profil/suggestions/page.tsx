import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getProfile } from "@/application/get-profile";
import { getMySuggestions } from "@/application/suggestions";
import { SuggestionList } from "@/components/suggestions/suggestion-list";
import { createSupabaseSuggestionRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { getCurrentUser, getSessionClient, getSessionProfiles } from "../../session";

const text = messages.suggestions.list;

export const metadata: Metadata = { title: text.title };

/** « Mes suggestions » (#1349): what the player sent, its status and the team's reply. */
export default async function MySuggestionsPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/suggestions")}`);
  const profile = await getProfile({ profiles: await getSessionProfiles() }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent("/profil/suggestions")}`);
  const mine = await readOr(
    "my suggestions",
    getMySuggestions({
      suggestions: createSupabaseSuggestionRepository(await getSessionClient()),
    }).execute({ userId: user.userId, now: new Date() }),
    null,
  );

  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-6">
      <Link
        href="/profil/idee"
        className="inline-flex min-h-11 items-center self-start font-semibold text-primary"
      >
        {text.back}
      </Link>
      <h1 className="font-display text-3xl font-extrabold uppercase leading-tight">{text.title}</h1>
      <SuggestionList
        suggestions={mine?.suggestions ?? null}
        remainingToday={mine?.remainingToday ?? 0}
      />
    </main>
  );
}
