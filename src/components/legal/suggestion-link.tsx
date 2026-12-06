"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { messages } from "@/app/messages.fr";

/**
 * « 💡 Une idée ? » in the footer (#1349): opens the suggestion form with the page the player is
 * on, so that « Page concernée » is filled in and « Retour » leads back here.
 */
export function SuggestionLink({ className }: { className: string }) {
  const pathname = usePathname() || "/";
  return (
    <Link href={`/profil/idee?${new URLSearchParams({ depuis: pathname })}`} className={className}>
      {messages.suggestions.footerEntry}
    </Link>
  );
}
