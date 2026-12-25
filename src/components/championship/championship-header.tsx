import Link from "next/link";

import { ChevronLeft } from "@/components/game/icons";

/** The head of a page of a championship game (the pentathlon, « Ma sélection »): the way back, the title and a line under it. */
export function ChampionshipHeader({
  back,
  title,
  line,
}: {
  back: { href: string; label: string };
  title: string;
  line?: string;
}) {
  return (
    <header className="flex flex-col gap-1.5">
      <Link
        href={back.href}
        className="-ml-1 inline-flex min-h-11 items-center gap-1 self-start text-sm font-bold text-game-ink-soft"
      >
        <ChevronLeft className="size-[18px] shrink-0" strokeWidth={2.4} />
        {back.label}
      </Link>
      <h1 className="font-game text-[38px] leading-[0.94] font-black break-words uppercase">
        {title}
      </h1>
      {line && <p className="text-sm text-game-ink-soft">{line}</p>}
    </header>
  );
}
