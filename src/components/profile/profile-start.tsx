import Link from "next/link";

import { messages } from "@/app/messages.fr";

const text = messages.profile.start;

/**
 * The profile before the first computed event (#799, #1489): one tartan card instead of empty
 * tiles, curves and greyed medals. It sends to the next open final.
 */
export function ProfileStart({
  predictions,
  final,
}: {
  /** Predictions saved so far, none computed yet. */
  predictions: number;
  /** The next open final, null when none is open. */
  final: { slug: string; discipline: string } | null;
}) {
  return (
    <section
      aria-labelledby="profile-start"
      className="flex flex-col gap-3 rounded-card bg-game-tartan p-4 text-white"
    >
      <h2 id="profile-start" className="font-game text-2xl leading-none font-black uppercase">
        {predictions === 0 ? text.title : text.waitingTitle}
      </h2>
      <p className="text-sm">{predictions === 0 ? text.body : text.waiting(predictions)}</p>
      <Link
        href={final ? `/epreuves/${final.slug}` : "/competitions"}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-white px-4 text-center font-extrabold text-game-night focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
      >
        {final ? text.playDiscipline(final.discipline) : text.browse}
      </Link>
    </section>
  );
}
