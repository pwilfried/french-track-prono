"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { Check, Copy, Upload } from "@/components/game/icons";
import { formatInviteCode } from "@/domain/league";
import { reportError } from "@/lib/report-error";

import { CodeBib } from "./code-bib";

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

const BUTTON =
  "inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl px-3 text-[15px] font-extrabold focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none";
const SHARE_BUTTON = `${BUTTON} bg-game-action text-white shadow-[0_4px_0_var(--game-action-shadow)] active:translate-y-0.5 active:shadow-[0_2px_0_var(--game-action-shadow)] motion-reduce:active:translate-y-0`;

/**
 * The invite code on a bib (#1617), with « Copier le code » and « Partager » (the phone's share
 * sheet for the link when the browser has one, a copy otherwise). A public league only shares its
 * link: it is found in « Découvrir », never by a code (#1098).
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
        <button type="button" onClick={share} className={`${SHARE_BUTTON} w-full`}>
          <Upload className="size-4" />
          {messages.leagues.share}
        </button>
        <p role="status" className="text-center text-sm font-semibold empty:hidden">
          {copied ? messages.leagues.linkCopied : ""}
        </p>
        <p className="rounded-2xl bg-game-card p-4 text-sm text-game-ink-soft ring-1 ring-game-edge">
          {messages.leagues.publicLinkNote}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col items-center gap-3">
        <CodeBib caption={messages.leagues.codeCaption} code={formatInviteCode(code)} />
        <p className="text-center text-[13px] text-game-ink-soft">{messages.leagues.codeNote}</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => copy(code)}
          className={`${BUTTON} border-2 border-game-edge-strong text-game-ink`}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? messages.leagues.copied : messages.leagues.copy}
        </button>
        <button type="button" onClick={share} className={SHARE_BUTTON}>
          <Upload className="size-4" />
          {messages.leagues.share}
        </button>
      </div>
      <p role="status" className="sr-only">
        {copied ? messages.leagues.copied : ""}
      </p>
      <p className="rounded-2xl bg-game-card p-4 text-[13px] leading-snug text-game-ink-soft ring-1 ring-game-edge">
        {messages.leagues.linkNote}
      </p>
    </div>
  );
}
