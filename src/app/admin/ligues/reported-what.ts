import { messages } from "@/app/messages.fr";
import { isPresetMessage } from "@/domain/moment-reactions";
import { isReaction } from "@/domain/reveal";

/** « Bien joué ! » for a reported message, « Clap rythmé » for a reaction (#1728). */
export const reportedWhat = ({ kind, code }: { kind: string; code: string }): string =>
  kind === "message" && isPresetMessage(code)
    ? `« ${messages.leagues.feed.reactions.messages[code]} »`
    : isReaction(code)
      ? `« ${messages.reactions.names[code]} »`
      : code;
