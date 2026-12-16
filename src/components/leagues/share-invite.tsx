"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { buttonVariants } from "@/components/ui/button";
import { formatInviteCode } from "@/domain/league";
import { reportError } from "@/lib/report-error";

/**
 * Shares an invite link with the phone's share sheet (when the browser has one), or copies it as
 * the fallback; `copy` copies any text. `copied` tells the player the clipboard got it.
 */
export function useInviteShare({
  path,
  title,
  text,
}: {
  path: string;
  title: string;
  text: string;
}) {
  const [copied, setCopied] = useState(false);
  const link = () => `${window.location.origin}${path}`;

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url: link() });
      } catch (error) {
        // Cancelled by the player: nothing to do (not reported either).
        reportError(error, "share-invite");
      }
      return;
    }
    await copy(link());
  };
  return { copied, share, copy };
}

/**
 * The invite code, big and easy to read, with the phone's share sheet for the link (when the
 * browser has one) and a copy button as the fallback.
 */
export function ShareInvite({
  code,
  leagueName,
  path = `/rejoindre/${code}`,
  shareText = messages.leagues.shareText(leagueName),
  isPublic = false,
  game = false,
}: {
  /** The game direction (#1624): the code on a bib, red and outlined buttons. */
  game?: boolean;
  code: string;
  leagueName: string;
  /** A public league is joined from « Découvrir »: only the link is shared, never the code (#1098). */
  isPublic?: boolean;
  /** Where the link leads: the prediction leagues by default, `/manager/rejoindre…` for Manager. */
  path?: string;
  shareText?: string;
}) {
  const { copied, share, copy } = useInviteShare({ path, title: leagueName, text: shareText });

  if (game) {
    return (
      <div className="flex flex-col gap-3">
        {!isPublic && (
          <p className="mx-auto flex w-full max-w-72 flex-col overflow-hidden rounded-2xl bg-white text-center text-game-bib-ink shadow-[0_3px_0_rgb(0_0_0/0.25)]">
            <span className="bg-game-action px-3 py-1 text-xs font-extrabold text-white">
              {messages.leagues.codeCaption}
            </span>
            <span className="py-3 font-game text-5xl leading-none font-black tracking-[0.12em] break-all">
              {formatInviteCode(code)}
            </span>
          </p>
        )}
        <div className={isPublic ? "" : "grid grid-cols-2 gap-3"}>
          {!isPublic && (
            <button type="button" onClick={() => copy(code)} className={GAME_OUTLINE_BUTTON}>
              {copied ? messages.leagues.copied : messages.leagues.copy}
            </button>
          )}
          <button type="button" onClick={share} className={GAME_ACTION_BUTTON}>
            {messages.leagues.share}
          </button>
        </div>
        <p
          role="status"
          className="text-center text-sm font-semibold text-game-ink-soft empty:hidden"
        >
          {copied ? (isPublic ? messages.leagues.linkCopied : messages.leagues.copied) : ""}
        </p>
        <p className="text-sm text-game-ink-soft">
          {isPublic ? messages.leagues.publicLinkNote : messages.leagues.linkNote}
        </p>
      </div>
    );
  }

  if (isPublic) {
    return (
      <div className="flex flex-col gap-3">
        <button type="button" onClick={share} className={`${buttonVariants()} w-full`}>
          {messages.leagues.share}
        </button>
        <p role="status" className="text-center text-sm font-semibold empty:hidden">
          {copied ? messages.leagues.linkCopied : ""}
        </p>
        <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
          {messages.leagues.publicLinkNote}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-card border-2 border-dashed border-primary bg-card p-4 text-center">
        <span className="block text-sm text-muted-foreground">{messages.leagues.codeCaption}</span>
        <span className="block font-mono text-4xl font-extrabold tracking-[0.25em]">
          {formatInviteCode(code)}
        </span>
        <span className="block text-sm text-muted-foreground">{messages.leagues.codeNote}</span>
      </p>
      <button type="button" onClick={share} className={`${buttonVariants()} w-full`}>
        {messages.leagues.share}
      </button>
      <button
        type="button"
        onClick={() => copy(code)}
        className={`${buttonVariants({ variant: "muted" })} w-full`}
      >
        {copied ? messages.leagues.copied : messages.leagues.copy}
      </button>
      <p role="status" className="sr-only">
        {copied ? messages.leagues.copied : ""}
      </p>
      <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
        {messages.leagues.linkNote}
      </p>
    </div>
  );
}
