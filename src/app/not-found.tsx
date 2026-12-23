import type { Metadata } from "next";
import Link from "next/link";

import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";

import { messages } from "./messages.fr";

const text = messages.notFound;

export const metadata: Metadata = { title: text.title };

/** Unknown addresses and `notFound()` calls land here, in French, with the 404 status kept (#982). */
export default function NotFound() {
  return (
    <main id="main" className="game-surface flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8">
        <h1 className={PAGE_TITLE}>{text.title}</h1>
        <p className="text-game-ink-soft">{text.body}</p>
        <Link href="/" className={GAME_ACTION_BUTTON}>
          {text.home}
        </Link>
      </div>
    </main>
  );
}
