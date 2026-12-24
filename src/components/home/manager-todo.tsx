import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { ChevronRight } from "@/components/game/icons";
import { Bib } from "@/components/game/bib";
import { SECTION_TITLE } from "@/components/game/section-title";
import { countdown, splitDuration } from "@/domain/countdown";
import type { ExpressOpenEvening } from "@/application/manager-express-team";
import { MANAGER_TODO_LIMIT, type ManagerTodo } from "@/domain/manager-home-todo";

const text = messages.playerHome.manager;
const card = messages.managerLeagueCard;
const SOON_SECONDS = 3 * 3600;

function due(todo: ManagerTodo, now: Date) {
  const left = countdown(now, todo.dueAt);
  if (left.phase !== "open") return null;
  const duration = messages.countdown.duration(splitDuration(left.remainingSeconds));
  return {
    label: todo.kind === "mercato" ? card.roundEnds(duration) : card.lineupLocks(duration),
    soon: left.remainingSeconds < SOON_SECONDS,
  };
}

export type HomeExpress = ExpressOpenEvening & { composed: boolean };

/** The open Manager express evening (#2042, boards/2039 view 9): one line of the block. */
function ExpressLine({ express, now }: { express: HomeExpress; now: Date }) {
  const e = text.express;
  const left = countdown(now, express.lockAt);
  const duration =
    left.phase === "open"
      ? messages.countdown.duration(splitDuration(left.remainingSeconds))
      : null;
  const soon = left.phase === "open" && left.remainingSeconds < SOON_SECONDS;
  return (
    <li>
      <Link
        href={`/manager/express/${express.id}`}
        className="flex min-h-16 items-center gap-3 rounded-card bg-game-card p-3.5 text-game-ink ring-1 ring-game-line focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold break-words">
            {express.composed ? e.cueComposed : e.cue}
          </span>
          <span className="text-sm break-words text-game-ink-soft">
            {express.composed ? e.lineComposed : e.line(express.events, express.budget)}
          </span>
          {duration && (
            <span
              className={`text-sm break-words ${soon ? "text-game-alert-text" : "text-game-ink-soft"}`}
            >
              {e.locks(duration)}
            </span>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-game-ink-soft" />
      </Link>
    </li>
  );
}

/**
 * « Manager » of the home (#1988): what waits for the player in their Manager leagues, three
 * lines at most, then « Tout voir (n) ». Nothing to do: no block, no title.
 */
export function ManagerTodoBlock({
  todos,
  now,
  express = null,
}: {
  todos: ManagerTodo[];
  now: Date;
  /** The open Manager express evening (#2042): shown even without a Manager league. */
  express?: HomeExpress | null;
}) {
  if (todos.length === 0 && !express) return null;
  return (
    <section aria-labelledby="home-manager" className="flex flex-col gap-2">
      <h2 id="home-manager" className={SECTION_TITLE}>
        {text.title}
      </h2>
      <ul className="flex flex-col gap-2">
        {express && <ExpressLine express={express} now={now} />}
        {todos.slice(0, MANAGER_TODO_LIMIT).map((todo) => {
          const left = due(todo, now);
          return (
            <li key={todo.leagueId}>
              <Link
                href={todo.href}
                className="flex min-h-16 items-center gap-3 rounded-card bg-game-card p-3.5 text-game-ink ring-1 ring-game-line focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
              >
                <Bib number={todo.tag} size="md" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold break-words">{card.cue[todo.kind]}</span>
                  <span className="text-sm break-words text-game-ink-soft">
                    {text.line(todo.leagueName, todo.opponent)}
                  </span>
                  {left && (
                    <span
                      className={`text-sm break-words ${left.soon ? "text-game-alert-text" : "text-game-ink-soft"}`}
                    >
                      {left.label}
                    </span>
                  )}
                </span>
                <ChevronRight className="size-5 shrink-0 text-game-ink-soft" />
              </Link>
            </li>
          );
        })}
      </ul>
      {todos.length > MANAGER_TODO_LIMIT && (
        <Link
          href="/manager"
          className="inline-flex min-h-11 items-center self-center text-sm font-bold underline underline-offset-4"
        >
          {text.seeAll(todos.length)}
        </Link>
      )}
    </section>
  );
}
