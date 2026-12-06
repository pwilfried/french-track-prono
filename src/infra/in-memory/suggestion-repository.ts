import { UseCaseError } from "@/application/errors";
import type {
  InboxSuggestion,
  MySuggestion,
  SuggestionRepository,
} from "@/application/suggestions";
import { remainingToday } from "@/domain/suggestion";

type Row = InboxSuggestion & { userId: string };

const mine = (r: Row): MySuggestion => ({
  id: r.id,
  kind: r.kind,
  text: r.text,
  page: r.page,
  status: r.status,
  reply: r.reply,
  createdAt: r.createdAt,
});

/**
 * Test double of the SuggestionRepository port: one store, a session per player, as with row level
 * security (a player reaches their own suggestions, an admin all of them).
 */
export function createInMemorySuggestionStore(now: () => Date = () => new Date()) {
  const rows: Row[] = [];
  return {
    session({
      userId,
      pseudo,
      isAdmin = false,
    }: {
      userId: string;
      pseudo?: string;
      isAdmin?: boolean;
    }): SuggestionRepository {
      return {
        async send(_userId, suggestion) {
          const at = now();
          const sent = rows.filter((r) => r.userId === userId).map((r) => r.createdAt);
          if (remainingToday(sent, at) === 0) throw new UseCaseError("SUGGESTION_LIMIT");
          rows.unshift({
            ...suggestion,
            id: crypto.randomUUID(),
            userId,
            pseudo: pseudo ?? null,
            status: "received",
            reply: null,
            createdAt: at,
          });
        },
        async listMine() {
          return rows.filter((r) => r.userId === userId).map(mine);
        },
        async listAll() {
          if (!isAdmin) return "not_admin";
          return rows.map((r) => ({ ...mine(r), pseudo: r.pseudo }));
        },
        async setStatus(id, status, reply) {
          if (!isAdmin) return "not_admin";
          const row = rows.find((r) => r.id === id);
          if (!row) throw new UseCaseError("SUGGESTION_UNKNOWN");
          row.status = status;
          row.reply = reply;
        },
      };
    },
  };
}
