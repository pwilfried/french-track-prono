import { messages } from "@/app/messages.fr";
import { ChipStatus, type ChipTone } from "@/components/ui/chip-status";
import type { SuggestionStatus } from "@/domain/suggestion";

/** Blue when received, orange when planned, green when done, grey when not for now (#1349). */
const TONE: Record<SuggestionStatus, ChipTone> = {
  received: "brand",
  studying: "ghost",
  planned: "gold",
  done: "ok",
  declined: "neutral",
};

/** The status of a suggestion, as a chip. */
export function SuggestionStatusChip({ status }: { status: SuggestionStatus }) {
  return <ChipStatus tone={TONE[status]}>{messages.suggestions.status[status]}</ChipStatus>;
}
