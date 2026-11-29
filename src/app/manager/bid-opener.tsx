import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import { ChipStatus } from "@/components/ui/chip-status";

const text = messages.catalogue;

/**
 * The folded bid of one catalogue card (#503): the current bid, if any, and the button that opens
 * the form. The button names its athlete, so the 60 of the catalogue can be told apart (#983).
 * Before the mercato opens, the same for a line of the draft (#1167).
 */
export function BidOpener({
  name,
  current,
  draft = false,
  onOpen,
}: {
  name: string;
  current: number | null;
  /** A line of the draft of bids, before the mercato opens (#1167). */
  draft?: boolean;
  onOpen: () => void;
}) {
  const changing = current !== null;
  const label = draft
    ? changing
      ? text.draft.changeOn(name)
      : text.draft.prepareOn(name)
    : changing
      ? text.changeOn(name)
      : text.bidOn(name);
  return (
    <div className="flex flex-col gap-2">
      {current !== null && (
        <ChipStatus tone="brand" className="justify-center">
          {draft ? text.draft.line(current) : text.myBid(current)}
        </ChipStatus>
      )}
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        className={`${buttonVariants({ variant: changing ? "outline" : "default" })} w-full px-3 text-sm`}
      >
        {changing ? text.change : draft ? text.draft.prepare : text.bid}
      </button>
    </div>
  );
}
