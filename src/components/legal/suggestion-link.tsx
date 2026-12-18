"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { messages } from "@/app/messages.fr";
import { Bulb } from "@/components/game/icons";

/**
 * « Une idée pour l'app ? Dis-le-nous » in the footer (#1349, #1847): opens the suggestion form
 * with the page the player is on, so that « Page concernée » is filled in and « Retour » leads
 * back here. A dashed button with a line bulb, no emoji.
 */
export function SuggestionLink({ className }: { className: string }) {
  const pathname = usePathname() || "/";
  return (
    <Link href={`/profil/idee?${new URLSearchParams({ depuis: pathname })}`} className={className}>
      <Bulb aria-hidden="true" className="size-[22px] shrink-0 text-game-gold-stroke" />
      <span className="flex-1">{messages.suggestions.footerEntry}</span>
    </Link>
  );
}
