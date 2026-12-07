import Link from "next/link";

import { messages } from "@/app/messages.fr";

const text = messages.familyRanking;

/** Where « Choisir ma discipline » leads: the profile, « Privé » open (#1342). */
export const CHOOSE_DISCIPLINE_HREF = "/profil/modifier?section=discipline#ma-discipline";

/**
 * The reminder of the ranking by family (#1342), for a player who ticked no discipline: tick yours
 * to be ranked with your own.
 */
export function FamilyReminder() {
  return (
    <section className="flex flex-col gap-1 rounded-card border-2 border-dashed border-border bg-card p-4">
      <p className="font-semibold">{text.reminder}</p>
      <Link
        href={CHOOSE_DISCIPLINE_HREF}
        className="inline-flex min-h-11 items-center self-start text-sm font-bold text-primary underline underline-offset-4"
      >
        {text.reminderLink}
      </Link>
    </section>
  );
}
