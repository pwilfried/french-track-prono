import { cn } from "@/lib/utils";

/** The paper of a code bib: white with the bib ink, a hairline and a slab shadow (#1617). */
export const CODE_BIB_PAPER =
  "overflow-hidden rounded-2xl bg-white text-game-bib-ink shadow-[0_0_0_1px_var(--game-bib-line),0_6px_0_rgb(0_0_0/0.2)]";

/** The big capitals of a code, in Barlow Condensed with wide spacing. */
export const CODE_BIB_DIGITS = "font-game font-black uppercase tabular-nums";

/**
 * An invite code on a bib (#1617): a red band with the caption, then the code in big capitals.
 * Tilted a little, like a bib pinned by hand; the code is text, so it is read and copied as such.
 */
export function CodeBib({
  caption,
  code,
  className,
}: {
  caption: string;
  code: string;
  className?: string;
}) {
  return (
    <div className={cn(CODE_BIB_PAPER, "w-[260px] max-w-full -rotate-2", className)}>
      <div className="h-5 bg-game-action text-center text-[11px] leading-5 font-extrabold text-white">
        {caption}
      </div>
      <p
        className={cn(
          CODE_BIB_DIGITS,
          "py-1.5 pb-2.5 text-center text-[58px] leading-[1.15] tracking-[6px]",
        )}
      >
        {code}
      </p>
    </div>
  );
}
