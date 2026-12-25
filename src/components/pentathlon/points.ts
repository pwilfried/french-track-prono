/** The points of a pentathlon question, as the admin and the players read them (« 1 000 »). */
export const pentathlonPoints = (n: number) =>
  Number.isFinite(n) ? n.toLocaleString("fr-FR") : "0";
