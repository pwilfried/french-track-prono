/** The queue of the reports (#1925), or only what waits on one player, from their file. */
export const reportsHref = (playerId?: string) =>
  playerId ? `/admin/signalements?joueur=${playerId}` : "/admin/signalements";
