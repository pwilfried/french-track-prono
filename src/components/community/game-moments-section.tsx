"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { Bib } from "@/components/game/bib";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ChevronRight } from "@/components/game/icons";
import { SECTION_TITLE } from "@/components/game/section-title";
import type { GameMomentRow, GameMomentsView, ShownGameMoment } from "@/domain/game-moments";
import { cn } from "@/lib/utils";

import { COMMUNITY_CARD } from "./community-tile";

const text = messages.community.game;

/** The lines shown first under the screen, then « Voir plus » opens ten more at a time. */
const FIRST_LINES = 3;
const MORE_LINES = 10;

/** Where a tap leads: the ranking concerned, or the result of the final. */
export function gameMomentHref(m: ShownGameMoment): string {
  switch (m.kind) {
    case "new_leader":
      return "/classement";
    case "family_leader":
      return m.animal ? `/classement?famille=${m.animal}` : "/classement";
    case "club_leader":
      return "/classement?clubs=1";
    case "rare_podium":
      return m.eventSlug ? `/epreuves/${m.eventSlug}` : "/classement";
  }
}

const event = (m: ShownGameMoment) =>
  m.discipline && m.gender ? messages.events.name(m.discipline, m.gender) : "";
const pts = (n: number | undefined) => text.points(n ?? 0);
const plural = (m: ShownGameMoment) => (m.animal ? messages.familyRanking.plural[m.animal] : "");

function heroTitle(m: ShownGameMoment): string {
  switch (m.kind) {
    case "new_leader":
      return m.isMe ? text.youLeader : text.newLeader;
    case "family_leader":
      return text.newFamily(plural(m));
    case "club_leader":
      return m.isMe ? text.yourClub : text.newClub;
    case "rare_podium":
      return text.rare;
  }
}

/** « Juste devant Rapide Bison, 405 pts. », when the one behind is still there. */
function JustAhead({ m }: { m: ShownGameMoment }) {
  const who = m.kind === "club_leader" ? m.otherClubName : m.otherPseudo;
  if (!who || m.otherPoints === undefined) return null;
  return <p className="text-sm text-game-ink-soft">{text.justAhead(who, pts(m.otherPoints))}</p>;
}

/** The screen of the stadium (#1992): the biggest moment of the evening, dark in both themes. */
function StadiumScreen({ m }: { m: ShownGameMoment }) {
  const title = heroTitle(m);
  return (
    <div className="game-night-tokens flex flex-col">
      <Link
        href={gameMomentHref(m)}
        aria-label={title}
        className="rounded-2xl border-4 border-game-card bg-game-nav p-4 text-game-ink hover:brightness-110"
      >
        <p className="font-game text-4xl leading-none font-black break-words uppercase">{title}</p>
        {m.kind === "rare_podium" ? (
          <div className="mt-3 flex flex-col gap-1">
            <p className="text-base font-bold break-words">
              {text.rareFound(m.finders ?? 0, m.predictions ?? 0, event(m))}
            </p>
            {m.isMe && <p className="text-sm font-bold text-game-gold">{text.youFound}</p>}
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-3">
            {m.kind === "club_leader" ? null : m.animal && m.kind === "family_leader" ? (
              <Animal kind={m.animal} size="medium" />
            ) : (
              <Bib number={m.bib ? String(m.bib.number) : null} band={m.bib?.color} size="lg" />
            )}
            <span className="flex min-w-0 flex-col">
              <span className="text-lg font-bold break-words">
                {m.kind === "club_leader" ? m.clubName : m.isMe ? text.me : m.pseudo}
              </span>
              <span className="font-game text-3xl leading-none font-black text-game-gold">
                {pts(m.points)}
              </span>
            </span>
          </div>
        )}
        <div className="mt-2">
          {m.kind === "club_leader" && (
            <p className="text-sm text-game-ink-soft">{text.clubAverage}</p>
          )}
          <JustAhead m={m} />
        </div>
      </Link>
      <span aria-hidden className="mx-10 flex h-4 justify-between">
        <span className="w-2 bg-game-card" />
        <span className="w-2 bg-game-card" />
      </span>
    </div>
  );
}

const LINE = "flex min-h-11 items-center gap-3 py-2 hover:bg-game-tile";

function MomentLine({ m }: { m: ShownGameMoment }) {
  const sentence =
    m.kind === "rare_podium"
      ? text.rareFound(m.finders ?? 0, m.predictions ?? 0, event(m))
      : m.kind === "club_leader"
        ? text.clubLine(m.clubName ?? "")
        : m.kind === "new_leader"
          ? text.leaderLine(m.isMe ? text.me : (m.pseudo ?? ""))
          : `${text.newFamily(plural(m))} : ${m.isMe ? text.me : m.pseudo}`;
  const label =
    m.kind === "rare_podium" ? (m.isMe ? text.youFound : text.rareLabel) : pts(m.points);
  return (
    <Link href={gameMomentHref(m)} className={cn(COMMUNITY_CARD, LINE)}>
      {m.kind === "rare_podium" ? (
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-game-action font-mono font-black text-white"
        >
          {m.finders}
        </span>
      ) : m.kind === "family_leader" && m.animal ? (
        <Animal kind={m.animal} />
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-bold break-words text-game-ink">{sentence}</span>
        <span className="text-xs text-game-ink-soft">{label}</span>
      </span>
      <span aria-hidden className="shrink-0">
        <ChevronRight />
      </span>
    </Link>
  );
}

/** The families of one evening on one line: their animals, each new 1st and their family. */
function FamiliesLine({ families }: { families: ShownGameMoment[] }) {
  if (families.length === 1) return <MomentLine m={families[0]} />;
  return (
    <div className={COMMUNITY_CARD}>
      <p className="text-sm font-bold text-game-ink">{text.familiesChange(families.length)}</p>
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {families.map((f) => (
          <li key={f.key}>
            <Link
              href={gameMomentHref(f)}
              className="flex min-h-11 flex-col items-center gap-1 rounded-xl p-1 text-center hover:bg-game-tile"
            >
              <Animal kind={f.animal ?? "locked"} />
              <span className="w-full text-xs font-bold break-words text-game-ink">
                {f.isMe ? text.me : f.pseudo}
              </span>
              <span className="text-xs text-game-ink-soft">
                {f.animal ? messages.band.animals[f.animal] : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Row({ row }: { row: GameMomentRow }) {
  return row.kind === "families" ? (
    <FamiliesLine families={row.families} />
  ) : (
    <MomentLine m={row} />
  );
}

/**
 * « Dans tout le jeu » (#1992): the biggest moment of the last evening on the screen of the
 * stadium, then the other moments, three lines first and ten more with each « Voir plus ».
 * `today` (YYYY-MM-DD, Paris) says « Ce soir ». Nothing at all without a moment.
 */
export function GameMomentsSection({
  view,
  today,
}: {
  view: GameMomentsView | null;
  today: string;
}) {
  const [shown, setShown] = useState(FIRST_LINES);
  if (!view) return null;
  return (
    <section aria-labelledby="feed-game" className="flex flex-col gap-2">
      <h2 id="feed-game" className={SECTION_TITLE}>
        {text.title}
      </h2>
      <p className="-mt-1 text-xs text-game-ink-soft">
        {text.when(view.day, today, view.competitionName)}
      </p>
      <StadiumScreen m={view.hero} />
      {view.rows.length > 0 && (
        <ul className="flex flex-col gap-2">
          {view.rows.slice(0, shown).map((row) => (
            <li key={row.key}>
              <Row row={row} />
            </li>
          ))}
        </ul>
      )}
      {view.rows.length > shown && (
        <button
          type="button"
          className={GAME_OUTLINE_BUTTON}
          onClick={() => setShown((n) => n + MORE_LINES)}
        >
          {text.seeMore}
        </button>
      )}
    </section>
  );
}
