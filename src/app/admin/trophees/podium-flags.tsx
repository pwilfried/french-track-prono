"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { PodiumFlag } from "@/application/ranking-exclusions";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { SECTION_TITLE } from "@/components/game/section-title";

import { dismissFlagAction, undoFlagAction, type FlagState } from "./exclusion-actions";

const text = messages.adminExclusion;

/**
 * « Podium à vérifier » (#1316, mock-up boards/1315/Recompenses): each suspect group computed in
 * the database, with « Voir et exclure » or « Rien à reprocher », then « Annuler » in place.
 */
export function PodiumFlags({ flags }: { flags: PodiumFlag[] }) {
  if (flags.length === 0) return null;
  return (
    <section aria-labelledby="flags-title" className="flex flex-col gap-2">
      <h2 id="flags-title" className={SECTION_TITLE}>
        {text.flagsTitle}
      </h2>
      <ul className="flex flex-col gap-2">
        {flags.map((flag) => (
          <li key={`${flag.leagueId}|${flag.players.map((p) => p.userId).join(",")}`}>
            <FlagCard flag={flag} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FlagCard({ flag }: { flag: PodiumFlag }) {
  const [state, setState] = useState<FlagState>({});
  const [pending, start] = useTransition();
  const pseudos = flag.players.map((p) => p.pseudo);
  const userIds = flag.players.map((p) => p.userId);
  const send = (action: () => Promise<FlagState>) => start(async () => setState(await action()));
  const kept = !!state.line;
  return (
    <article className="flex flex-col gap-2 rounded-card border-2 border-game-gold-stroke bg-card p-3">
      <h3 className="font-bold break-words">{text.flagTitle(pseudos, flag.leagueName)}</h3>
      {kept ? (
        <>
          <p role="status" className="text-sm">
            {text.kept}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => send(() => undoFlagAction(state.line!))}
            className={GAME_OUTLINE_BUTTON}
          >
            {pending ? text.undoing : text.undo}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm">
            {text.flagBody(pseudos, flag.sameEvents, flag.events, flag.sameDay)}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Link
              href={`/admin/trophees/exclure?joueur=${userIds[0]}&ligue=${flag.leagueId}`}
              className={GAME_ACTION_BUTTON}
            >
              {text.seeAndExclude}
            </Link>
            <button
              type="button"
              disabled={pending}
              onClick={() => send(() => dismissFlagAction(flag.leagueId, flag.season, userIds))}
              className={GAME_OUTLINE_BUTTON}
            >
              {pending ? text.keeping : text.keep}
            </button>
          </div>
        </>
      )}
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
    </article>
  );
}
