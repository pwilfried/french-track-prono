import type { ReactNode } from "react";

/** The frame of a page of a championship game: one narrow column on the night of the game. */
export function ChampionshipPage({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-3">{children}</div>
    </main>
  );
}
