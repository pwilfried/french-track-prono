import Link from "next/link";

import { messages } from "@/app/messages.fr";

import { pbShortDay } from "./format";

const text = messages.personalBests;

/** « PB ! » on the result of a final (#1828): the new score, what it beats and where. */
export function PersonalBestBanner({
  points,
  gain,
  previous,
}: {
  points: number;
  gain: number;
  previous: { place: string; startsAt: string };
}) {
  return (
    <section
      aria-label={text.beaten(points)}
      className="flex flex-col gap-3 rounded-card bg-game-tartan p-4 text-white"
    >
      <p className="font-game text-4xl leading-none font-black uppercase">{text.beaten(points)}</p>
      <p className="text-sm font-semibold">
        {text.beatenBy(gain, previous.place, pbShortDay(previous.startsAt))}
      </p>
      <Link
        href="/profil/pb"
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-4 font-bold text-game-night focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
      >
        {text.seeMine}
      </Link>
    </section>
  );
}
