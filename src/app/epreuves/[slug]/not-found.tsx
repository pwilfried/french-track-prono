import Link from "next/link";

import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";

import { messages } from "../../messages.fr";

export default function EventNotFound() {
  return (
    <main
      id="main"
      className="game-surface mx-auto flex w-full max-w-md flex-1 flex-col items-start gap-4 bg-game-page px-4 py-8 text-game-ink"
    >
      <p role="alert" className="w-full rounded-card bg-game-card p-4 ring-1 ring-game-line">
        {messages.errors.EVENT_NOT_FOUND}
      </p>
      <Link href="/competitions" className={GAME_OUTLINE_BUTTON}>
        {messages.event.back}
      </Link>
    </main>
  );
}
