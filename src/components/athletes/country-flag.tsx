/**
 * An athlete's country, written one way everywhere (#948, #1754): its IOC code in capitals, in a
 * small pill (no flag emoji, decision of 12 Dec 2026, #1472). The caller hides it from screen
 * readers when the code is said elsewhere.
 */
export function CountryFlag({ code }: { code: string }) {
  return (
    <span className="inline-flex min-h-5 items-center rounded-full bg-[var(--game-inset)] px-1.5 align-middle text-[11px] leading-none font-bold tracking-wide text-[var(--game-ink)] uppercase">
      {code}
    </span>
  );
}
