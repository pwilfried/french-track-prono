import Link from "next/link";

import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";

import { messages } from "../messages.fr";

export default function GoodbyePage() {
  return (
    <main id="main" className="game-surface flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8">
        <h1 className={PAGE_TITLE}>{messages.deleteAccount.title}</h1>
        <p className="text-game-ink-soft">{messages.deleteAccount.done}</p>
        <Link href="/" className={GAME_ACTION_BUTTON}>
          {messages.deleteAccount.home}
        </Link>
      </div>
    </main>
  );
}
