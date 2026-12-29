"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import type { ErrorCode } from "@/application/errors";
import { SubmitButton } from "@/components/account/submit-button";
import { SuggestionBib } from "./suggestion-bib";
import { SuggestionTrack } from "./suggestion-track";
import { suggestionPageKey } from "@/domain/suggestion-page";
import {
  SUGGESTION_KINDS,
  type SuggestionKind,
  SUGGESTION_PAGE_MAX,
  SUGGESTION_TEXT_MAX,
  SUGGESTION_TEXT_MIN,
} from "@/domain/suggestion";
import { useSafeActionState } from "@/lib/use-safe-action-state";

const text = messages.suggestions;

export type SuggestionFormState = {
  error?: ErrorCode;
  sent?: boolean;
  /** What the player typed, given back with an error so that nothing is lost. */
  values?: { kind: string; text: string; page: string };
};

export type SuggestionFormProps = {
  /** Sends the suggestion (a server action). */
  send: (state: SuggestionFormState, data: FormData) => Promise<SuggestionFormState>;
  /** The page the player came from, filled in for them. */
  initialPage: string;
  /** How many suggestions the player already sent. */
  mineCount: number;
  /** Five sent today: the limit is announced in place of the form. */
  limitReached: boolean;
  /** The state shown first (stories). */
  initialState?: SuggestionFormState;
};

/**
 * « Une idée pour l'app ? » (#1349): the kind, the message (10 to 1 000 characters), the page
 * concerned; then « Merci ! ». « Envoyer une autre idée » starts a fresh form.
 */
export function SuggestionForm(props: SuggestionFormProps) {
  const [round, setRound] = useState(0);
  return (
    <Form
      key={round}
      {...props}
      initialState={round === 0 ? props.initialState : undefined}
      another={() => setRound((r) => r + 1)}
    />
  );
}

function Form({
  send,
  initialPage,
  mineCount,
  limitReached,
  initialState = {},
  another,
}: SuggestionFormProps & { another: () => void }) {
  const [state, form] = useSafeActionState(send, initialState);
  const values = state.values ?? { kind: SUGGESTION_KINDS[0], text: "", page: initialPage };
  const [kind, setKind] = useState<SuggestionKind>(
    (SUGGESTION_KINDS as readonly string[]).includes(values.kind)
      ? (values.kind as SuggestionKind)
      : SUGGESTION_KINDS[0],
  );
  const [message, setMessage] = useState(values.text);
  const [page, setPage] = useState(values.page);
  const [editingPage, setEditingPage] = useState(false);
  const [short, setShort] = useState(false);

  if (state.sent) return <Thanks kind={kind} message={message} another={another} />;

  if (limitReached || state.error === "SUGGESTION_LIMIT") {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="text-game-ink-soft">
          {text.limit.text}
        </p>
        <Link href="/profil/suggestions" className={GAME_ACTION_BUTTON}>
          {text.limit.see}
        </Link>
      </div>
    );
  }

  const pageKey = suggestionPageKey(page);
  return (
    <form
      {...form}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        // Too short: say so under the form, keep what was typed, send nothing.
        if ([...message.trim()].length < SUGGESTION_TEXT_MIN) {
          event.preventDefault();
          setShort(true);
        }
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{text.kindGroup}</legend>
        <div className="grid grid-cols-3 gap-2">
          {SUGGESTION_KINDS.map((k) => (
            <label
              key={k}
              className="flex min-h-12 cursor-pointer items-center justify-center rounded-2xl border-2 border-game-edge-strong bg-transparent px-2 text-center text-[15px] font-extrabold text-game-ink has-[:checked]:border-game-gold has-[:checked]:bg-game-gold has-[:checked]:text-game-night has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-game-gold"
            >
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="sr-only"
              />
              {text.kind[k]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <SuggestionBib
          kind={kind}
          band={<label htmlFor="suggestion-text">{text.kind[kind]}</label>}
        >
          <textarea
            id="suggestion-text"
            name="text"
            rows={7}
            maxLength={SUGGESTION_TEXT_MAX}
            placeholder={text.placeholder[kind]}
            value={message}
            aria-label={text.message}
            aria-describedby="suggestion-note suggestion-counter"
            onChange={(event) => {
              setMessage(event.target.value);
              setShort(false);
            }}
            className="block w-full resize-none border-0 bg-transparent px-5 pt-4 pb-1 text-[17px] leading-[1.45] text-game-bib-ink placeholder:text-game-ink-soft focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-game-night"
          />
          <p
            id="suggestion-counter"
            aria-label={text.counterLabel(SUGGESTION_TEXT_MAX - [...message].length)}
            className="pb-3 text-center font-game text-[17px] leading-tight font-extrabold text-game-ink-soft tabular-nums"
          >
            {text.counter([...message].length, SUGGESTION_TEXT_MAX)}
          </p>
        </SuggestionBib>
        <p id="suggestion-note" className="text-sm text-game-ink-soft">
          {text.noPersonalData}
        </p>
      </div>

      <div className="flex min-h-14 flex-col justify-center gap-1 rounded-2xl bg-game-card px-3.5 py-1 ring-1 ring-game-edge">
        <div className="flex items-center gap-2.5">
          <span className="min-w-0 flex-1">
            <label htmlFor="suggestion-page" className="block text-[13px] text-game-ink-soft">
              {text.page}
            </label>
            {editingPage ? (
              <input
                id="suggestion-page"
                name="page"
                value={page}
                onChange={(event) => setPage(event.target.value)}
                maxLength={SUGGESTION_PAGE_MAX}
                aria-describedby="suggestion-page-hint"
                className="min-h-11 w-full bg-transparent font-bold text-game-ink focus-visible:outline-2 focus-visible:outline-game-night"
              />
            ) : (
              <>
                <input type="hidden" name="page" value={page} />
                <b id="suggestion-page" className="block break-words text-game-ink">
                  {pageKey ? text.pageNames[pageKey] : text.pageNames.other}
                </b>
              </>
            )}
          </span>
          {!editingPage && (
            <button
              type="button"
              onClick={() => setEditingPage(true)}
              className="min-h-11 px-1 text-sm font-bold text-game-ink underline underline-offset-4"
            >
              {text.pageChange}
            </button>
          )}
        </div>
        {editingPage && (
          <p id="suggestion-page-hint" className="pb-1 text-sm text-game-ink-soft">
            {text.pageHint}
          </p>
        )}
      </div>

      {(short || state.error) && (
        <p
          role="alert"
          className="rounded-2xl bg-game-card px-3.5 py-3 text-sm font-semibold text-game-ink ring-2 ring-game-alert-text"
        >
          {short ? text.tooShort : messages.errors[state.error!]}
        </p>
      )}

      <SubmitButton pendingLabel={text.sending} variant="game">
        {text.send}
      </SubmitButton>
      <Link
        href="/profil/suggestions"
        className="inline-flex min-h-11 items-center justify-center font-bold text-game-ink underline underline-offset-4"
      >
        {text.mine(mineCount)}
      </Link>
    </form>
  );
}

/** « Merci, c'est parti ! »: the bib that was sent, with its start on the track. */
function Thanks({
  kind,
  message,
  another,
}: {
  kind: SuggestionKind;
  message: string;
  another: () => void;
}) {
  return (
    <section role="status" aria-labelledby="suggestion-thanks" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2
          id="suggestion-thanks"
          className="font-game text-4xl leading-[0.94] font-black uppercase"
        >
          {text.thanks.title}
        </h2>
        <p className="text-game-ink-soft">{text.thanks.text}</p>
      </div>
      <SuggestionBib kind={kind}>
        <p className="px-[22px] pt-[18px] pb-6 text-[17px] leading-[1.45] break-words whitespace-pre-line">
          {message.trim()}
        </p>
      </SuggestionBib>
      <SuggestionTrack status="received" />
      <Link href="/profil/suggestions" className={GAME_ACTION_BUTTON}>
        {text.thanks.see}
      </Link>
      <button type="button" onClick={another} className={GAME_OUTLINE_BUTTON}>
        {text.thanks.another}
      </button>
    </section>
  );
}
