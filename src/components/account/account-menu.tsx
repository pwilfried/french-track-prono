import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { isAdmin } from "@/app/landing";
import {
  getCurrentUser,
  getSessionClient,
  getSessionOutfit,
  getSessionProfiles,
} from "@/app/session";
import { lookUpProfile } from "@/application/get-profile";
import { figureOf } from "@/components/game/figure-outfit";
import { PlayerFigure } from "@/components/game/player-figure";
import { buttonVariants } from "@/components/ui/button";

/** Right side of the top bar: sign-in link for a visitor, pseudo and head for a player, plus a way
 * back to the back-office for an admin. */
export async function AccountMenu({ returnTo }: { returnTo: string }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link
        href={`/connexion?next=${encodeURIComponent(returnTo)}`}
        className={buttonVariants({ size: "default" }) + " min-h-11 px-4 py-2 text-sm"}
      >
        {messages.account.signIn}
      </Link>
    );
  }

  const client = await getSessionClient();
  const [profile, admin] = await Promise.all([
    lookUpProfile({ profiles: await getSessionProfiles() }).execute({
      userId: user.userId,
    }),
    isAdmin(client, user.userId),
  ]);
  if (profile === null || profile === "unavailable") return null;
  const outfit = await getSessionOutfit(profile);

  return (
    <div className="flex min-w-0 items-center gap-2">
      {admin && (
        <Link
          href="/admin/tableau-de-bord"
          aria-label={messages.account.backOffice}
          title={messages.account.backOffice}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {/* A small round shield (#1447): the admin's way back, no longer the loudest button. */}
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6L12 3Z" />
          </svg>
        </Link>
      )}
      <Link
        href="/profil"
        aria-label={messages.account.myProfile}
        className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-border bg-card py-1 pl-4 pr-1 text-sm font-bold text-card-foreground"
      >
        <span className="truncate">{profile.pseudo}</span>
        <PlayerFigure outfit={figureOf(outfit)} view="head" size={36} decorative />
      </Link>
    </div>
  );
}
