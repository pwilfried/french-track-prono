import type { Metadata } from "next";
import { BackHeader } from "@/components/game/back-header";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getMyConsents } from "@/application/consents";
import { getProfile } from "@/application/get-profile";
import { ChipStatus } from "@/components/ui/chip-status";
import type { LegalText } from "@/domain/consent";
import { createSupabaseConsentRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { getCurrentUser, getSessionClient, getSessionProfiles } from "../../session";

const text = messages.consent.mine;
const CARD =
  "flex flex-col divide-y divide-game-line rounded-card bg-game-card ring-1 ring-game-line";
const ROW = "flex min-h-[60px] items-center justify-between gap-3 px-4 py-3";
const LINK = "font-bold text-game-ink underline underline-offset-4";
const HREF: Record<LegalText, string> = {
  terms: "/conditions-utilisation",
  privacy: "/confidentialite",
};

export const metadata: Metadata = { title: text.title };

/** « Mes consentements » (#1341): what the player accepted, and when. Read only. */
export default async function MyConsentsPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/consentements")}`);
  const profile = await getProfile({ profiles: await getSessionProfiles() }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent("/profil/consentements")}`);
  const consents = await readOr(
    "my consents",
    getMyConsents({
      consents: createSupabaseConsentRepository(await getSessionClient()),
    }).execute({ userId: user.userId }),
    null,
  );

  return (
    <main
      id="main"
      className="game-surface mx-auto flex w-full max-w-md flex-1 flex-col gap-5 bg-game-page px-4 py-6 text-game-ink"
    >
      <BackHeader
        href="/profil/reglages"
        label={text.back}
        title={text.title}
        subtitle={text.intro}
      />

      {consents ? (
        <ul className={CARD}>
          {consents.texts.map(({ text: legal, last, upToDate }) => (
            <li key={legal} className={ROW}>
              <div className="min-w-0">
                <Link href={HREF[legal]} className={LINK}>
                  {text[legal]}
                </Link>
                <p className="text-sm text-game-ink-soft">
                  {last ? text.acceptedOn(legal, last.acceptedAt) : text.never(legal)}
                </p>
              </div>
              <ChipStatus tone={upToDate ? "ok" : "gold"}>
                {upToDate ? text.upToDate : text.newVersion}
              </ChipStatus>
            </li>
          ))}
          <li className={ROW}>
            <div className="min-w-0">
              <p className="font-bold">{text.age}</p>
              <p className="text-sm text-game-ink-soft">{text.ageValue}</p>
            </div>
          </li>
        </ul>
      ) : (
        <p
          role="alert"
          className="rounded-card bg-game-card p-4 font-semibold ring-1 ring-game-line"
        >
          {text.unavailable}
        </p>
      )}

      <section aria-labelledby="cookies-title" className={`${CARD} px-4 py-3`}>
        <h2 id="cookies-title" className="font-bold">
          {text.cookiesTitle}
        </h2>
        <p className="text-sm text-game-ink-soft">{text.cookies}</p>
      </section>

      {/* « Télécharger mes données » joins here with the export (#1325). */}
      <Link
        href="/profil/supprimer"
        className="flex min-h-11 items-center justify-center text-sm font-semibold text-game-alert-text underline underline-offset-4"
      >
        {text.delete}
      </Link>
    </main>
  );
}
