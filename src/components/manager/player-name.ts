import { messages } from "@/app/messages.fr";

/** The name of a side of a Manager season; « Joueur parti » for one who left the league (#2954). */
export const playerName = (player: { pseudo: string | null }): string =>
  player.pseudo ?? messages.manager.playerLeft;
