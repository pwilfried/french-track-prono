import type { PseudoReportRepository } from "@/application/pseudo-reports";

/** As in the database: reports a player may send in 24 hours. */
const REPORTS = 20;

/** As private.pseudo_key(): capitals, accents and separators do not make another pseudo. */
const pseudoKey = (pseudo: string) =>
  pseudo
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase() || pseudo.replace(/\s/g, "");

/** Test double of the PseudoReportRepository port: one store, a session per player. */
export function createInMemoryPseudoReportStore() {
  const pseudos = new Map<string, string>();
  const reports: { by: string; playerId: string; pseudo: string }[] = [];
  return {
    /** A new player, or a new pseudo for one. */
    setPseudo(playerId: string, pseudo: string) {
      pseudos.set(playerId, pseudo);
    },
    session(me: string): PseudoReportRepository {
      const mine = () => reports.filter((r) => r.by === me);
      const stillTheirs = (r: { playerId: string; pseudo: string }) =>
        pseudoKey(pseudos.get(r.playerId) ?? "") === pseudoKey(r.pseudo);
      return {
        async listMine() {
          return mine()
            .filter(stillTheirs)
            .map((r) => pseudos.get(r.playerId)!);
        },
        async report(pseudo) {
          const player = [...pseudos].find(([id, theirs]) => theirs === pseudo && id !== me);
          if (!player) return "unknown";
          const [playerId] = player;
          if (mine().some((r) => r.playerId === playerId && stillTheirs(r))) return "done";
          if (mine().length >= REPORTS) return "too_many";
          reports.push({ by: me, playerId, pseudo });
          return "done";
        },
      };
    },
  };
}
