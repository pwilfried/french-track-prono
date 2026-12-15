"use client";

import { useEffect, useId, useState } from "react";

import type { Club } from "@/application/clubs";
import { messages } from "@/app/messages.fr";
import { SEARCH_MAX_LENGTH } from "@/domain/list-view";

import { Field } from "./field";

const text = messages.clubPicker;

export type ClubPickerValue = {
  club: Pick<Club, "id" | "name" | "city"> | null;
  newClubName: string;
  newClubCity: string;
};

/**
 * Finds the player's club as they type (accents and case ignored), or lets them type it when it
 * is missing (#340). Sends `clubId`, `newClubName` and `newClubCity` with the form.
 */
export function ClubPicker({
  initial,
  search,
  error,
  onClubName,
  game = false,
}: {
  initial: ClubPickerValue;
  search: (query: string) => Promise<Club[]>;
  error?: string;
  /** Told the club's name as it is picked or typed, empty when none (the bib prints it, #889). */
  onClubName?: (name: string) => void;
  /** The game direction (#1608): the field, the list and the links in the game tokens. */
  game?: boolean;
}) {
  const fieldClass = game
    ? "border-game-edge-strong! bg-game-inset! text-game-ink! focus-visible:border-game-gold!"
    : "";
  const link = game
    ? "min-h-11 self-start font-semibold text-game-ink underline underline-offset-4"
    : "min-h-11 self-start font-semibold text-primary underline underline-offset-4";
  const id = useId();
  const [club, pickClub] = useState(initial.club);
  const [typing, setTyping] = useState(initial.newClubName !== "");
  const [newName, setNewName] = useState(initial.newClubName);
  const setClub = (next: ClubPickerValue["club"]) => {
    pickClub(next);
    onClubName?.(next?.name ?? "");
  };
  const type = (on: boolean) => {
    setTyping(on);
    onClubName?.(on ? newName : (club?.name ?? ""));
  };
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Club[] | null>(null);

  useEffect(() => {
    if (club || typing || query.trim().length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const clubs = await search(query);
      if (!cancelled) setFound(clubs);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, club, typing, search]);

  const shown = query.trim().length >= 2 ? found : null;

  return (
    <fieldset className="flex flex-col gap-3">
      <legend
        className={
          game
            ? "text-sm font-bold uppercase tracking-wide text-game-ink-soft"
            : "text-sm font-bold uppercase tracking-wide text-muted-foreground"
        }
      >
        {text.legend}
      </legend>
      <input type="hidden" name="clubId" value={typing ? "" : (club?.id ?? "")} />
      <input type="hidden" name="clubName" value={club?.name ?? ""} />
      <input type="hidden" name="clubCity" value={club?.city ?? ""} />

      {typing ? (
        <div className="flex flex-col gap-3">
          <Field
            id={`${id}-name`}
            name="newClubName"
            label={text.newNameLabel}
            hint={text.newNameHint}
            defaultValue={initial.newClubName}
            onChange={(event) => {
              setNewName(event.target.value);
              onClubName?.(event.target.value);
            }}
            error={error}
            maxLength={120}
            className={fieldClass}
          />
          <Field
            id={`${id}-city`}
            name="newClubCity"
            label={text.newCityLabel}
            defaultValue={initial.newClubCity}
            maxLength={80}
            className={fieldClass}
          />
          <button type="button" onClick={() => type(false)} className={link}>
            {text.backToSearch}
          </button>
        </div>
      ) : club ? (
        <div
          className={
            game
              ? "flex min-h-12 items-center justify-between gap-3 rounded-2xl border-2 border-game-gold bg-game-inset px-3.5 py-2"
              : "flex min-h-12 items-center justify-between gap-3 rounded-2xl border-2 border-primary bg-muted px-3.5 py-2"
          }
        >
          <span>
            <span className="block font-bold">{club.name}</span>
            {club.city ? (
              <span
                className={
                  game ? "block text-sm text-game-ink-soft" : "block text-sm text-muted-foreground"
                }
              >
                {club.city}
              </span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => {
              setClub(null);
              setQuery("");
              setFound(null);
            }}
            className={
              game
                ? "min-h-11 shrink-0 font-semibold text-game-ink underline underline-offset-4"
                : "min-h-11 shrink-0 font-semibold text-primary underline underline-offset-4"
            }
          >
            {text.change}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Field
            id={`${id}-search`}
            type="search"
            label={text.searchLabel}
            hint={text.searchHint}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={SEARCH_MAX_LENGTH}
            autoComplete="off"
            error={error}
          />
          {shown ? (
            shown.length > 0 ? (
              <ul aria-label={text.results} className="flex flex-col gap-1.5">
                {shown.map((option) => (
                  <li key={option.id}>
                    <button
                      type="button"
                      onClick={() => setClub(option)}
                      className={
                        game
                          ? "flex min-h-12 w-full flex-col items-start rounded-2xl border-2 border-game-edge bg-game-inset px-3.5 py-2 text-left hover:border-game-gold focus-visible:border-game-gold focus-visible:outline-none"
                          : "flex min-h-12 w-full flex-col items-start rounded-2xl border-2 border-border bg-card px-3.5 py-2 text-left hover:border-primary focus-visible:border-primary focus-visible:outline-none"
                      }
                    >
                      <span className="font-bold">{option.name}</span>
                      {option.city ? (
                        <span
                          className={
                            game ? "text-sm text-game-ink-soft" : "text-sm text-muted-foreground"
                          }
                        >
                          {option.city}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p
                className={game ? "text-sm text-game-ink-soft" : "text-sm text-muted-foreground"}
                role="status"
              >
                {text.none}
              </p>
            )
          ) : null}
          <button type="button" onClick={() => type(true)} className={link}>
            {text.missing}
          </button>
        </div>
      )}
    </fieldset>
  );
}
