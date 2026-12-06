import {
  checkReply,
  checkSuggestion,
  isSuggestionStatus,
  remainingToday,
  suggestionCounts,
  type NewSuggestion,
  type SuggestionKind,
  type SuggestionStatus,
} from "@/domain/suggestion";

import { UseCaseError } from "./errors";

/** A suggestion as its author sees it in « Mes suggestions » (#1349). */
export type MySuggestion = {
  id: string;
  kind: SuggestionKind;
  text: string;
  page: string | null;
  status: SuggestionStatus;
  /** The team's short reply, if any. */
  reply: string | null;
  createdAt: Date;
};

/** A suggestion in the admins' inbox: with its author's pseudo (null once the account is gone). */
export type InboxSuggestion = MySuggestion & { pseudo: string | null };

/**
 * Port: the suggestions sent to the team. Real adapter = Supabase (the session's own rights: a
 * player reads their own, an admin reads all), fake = in memory.
 */
export interface SuggestionRepository {
  /** Sends it for the player; throws SUGGESTION_LIMIT past five a Paris day. */
  send(userId: string, suggestion: NewSuggestion): Promise<void>;
  /** The player's own suggestions, newest first. */
  listMine(userId: string): Promise<MySuggestion[]>;
  /** Every suggestion, newest first; "not_admin" for a player. */
  listAll(): Promise<InboxSuggestion[] | "not_admin">;
  /** Changes the status and the reply (null: none); throws SUGGESTION_UNKNOWN if it is gone. */
  setStatus(
    id: string,
    status: SuggestionStatus,
    reply: string | null,
  ): Promise<void | "not_admin">;
}

type Ports = { suggestions: SuggestionRepository };

/** « 💡 Une idée pour l'app ? »: the player sends an idea, a bug or anything else. */
export function sendSuggestion(ports: Ports) {
  return {
    async execute(input: { userId: string; kind: string; text: string; page: string }) {
      const suggestion = checkSuggestion(input);
      if (suggestion === "invalid") throw new UseCaseError("SUGGESTION_INVALID");
      await ports.suggestions.send(input.userId, suggestion);
    },
  };
}

/** « Mes suggestions »: what the player sent, with its status, and how many more today. */
export function getMySuggestions(ports: Ports) {
  return {
    async execute(input: { userId: string; now: Date }) {
      const suggestions = await ports.suggestions.listMine(input.userId);
      return {
        suggestions,
        remainingToday: remainingToday(
          suggestions.map((s) => s.createdAt),
          input.now,
        ),
      };
    },
  };
}

export type InboxFilter = { kind?: SuggestionKind; status?: SuggestionStatus };

/**
 * « 📬 Boîte à idées »: the suggestions of the chosen kind and status, the count of each status
 * for the chosen kind (for the status filter), and how many are still to read (received).
 */
export function getSuggestionInbox(ports: { suggestions: Pick<SuggestionRepository, "listAll"> }) {
  return {
    async execute(filter: InboxFilter) {
      const all = await ports.suggestions.listAll();
      if (all === "not_admin") return "not_admin" as const;
      const ofKind = filter.kind ? all.filter((s) => s.kind === filter.kind) : all;
      return {
        suggestions: filter.status ? ofKind.filter((s) => s.status === filter.status) : ofKind,
        counts: suggestionCounts(ofKind),
        todo: all.filter((s) => s.status === "received").length,
      };
    },
  };
}

/** The admin gives a suggestion its status and, if they wish, a short reply for the player. */
export function reviewSuggestion(ports: Ports) {
  return {
    async execute(input: { id: string; status: string; reply: string }) {
      const reply = checkReply(input.reply);
      if (!isSuggestionStatus(input.status) || reply === "invalid") {
        throw new UseCaseError("SUGGESTION_INVALID");
      }
      return ports.suggestions.setStatus(input.id, input.status, reply);
    },
  };
}
