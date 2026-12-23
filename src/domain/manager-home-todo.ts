/** What waits for the player in one Manager league, as the home lists it (#1988). */
export type ManagerTodoInput = {
  leagueId: string;
  leagueName: string;
  step: string;
  mercato: { round: number; endsAt: string } | null;
  lineup: { slug: string; lockAt: string } | null;
  round: { current: number } | null;
  /** The opponent of the next head-to-head, when there is one. */
  opponent: string | null;
};

export type ManagerTodo = {
  leagueId: string;
  leagueName: string;
  kind: "mercato" | "lineup";
  /** « T2 » (mercato round) or « J3 » (matchday). */
  tag: string;
  dueAt: string;
  opponent: string | null;
  href: string;
};

/** Shown on the home before « Tout voir »: the board's three lines. */
export const MANAGER_TODO_LIMIT = 3;

/**
 * One line per league with something to do (open bidding round, lineup to validate), the nearest
 * deadline first. A league with nothing to do gives no line: no line, no block.
 */
export function managerTodos(inputs: ManagerTodoInput[], now: string): ManagerTodo[] {
  const todos: ManagerTodo[] = [];
  for (const input of inputs) {
    if (input.step === "mercato" && input.mercato) {
      if (Date.parse(input.mercato.endsAt) <= Date.parse(now)) continue;
      todos.push({
        leagueId: input.leagueId,
        leagueName: input.leagueName,
        kind: "mercato",
        tag: `T${input.mercato.round}`,
        dueAt: input.mercato.endsAt,
        opponent: null,
        href: `/manager/${input.leagueId}`,
      });
    } else if (input.step === "lineup" && input.lineup && input.round) {
      if (Date.parse(input.lineup.lockAt) <= Date.parse(now)) continue;
      todos.push({
        leagueId: input.leagueId,
        leagueName: input.leagueName,
        kind: "lineup",
        tag: `J${input.round.current}`,
        dueAt: input.lineup.lockAt,
        opponent: input.opponent,
        href: `/manager/${input.leagueId}`,
      });
    }
  }
  return todos.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}
