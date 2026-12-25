/** Times of one page on one connection, in milliseconds (medians of the measured visits). */
export type Timings = { ttfb: number | null; content: number | null; hydrated: number | null };

export type PageResult = {
  name: string;
  path: string;
  normal: Timings;
  slow: Timings;
  /** Supabase requests of one visit (server and browser), null when the log could not be read. */
  requests: number | null;
};

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The pages that take longest to show their main content on the slow phone. */
export function slowest(pages: readonly PageResult[], count = 3): PageResult[] {
  return [...pages].sort((a, b) => (b.slow.content ?? 0) - (a.slow.content ?? 0)).slice(0, count);
}

/** One page after a quiet time (#2528): the first visit, then the usual ones. */
export type ColdResult = {
  name: string;
  path: string;
  first: Timings;
  warm: Timings;
  /** Who the app saw in the first visit: a signed-in player or a visitor, null when unknown. */
  viewer: string | null;
  /** Vercel's id of the first request, to look its start type up. */
  requestId: string | null;
};

const ms = (value: number | null) => (value === null ? "n/d" : String(Math.round(value)));

export function renderTable(pages: readonly PageResult[]): string {
  return [
    "| Page | TTFB | Contenu | Interactive | TTFB lent | Contenu lent | Interactive lent | Requêtes |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
    ...pages
      .map((p) =>
        [
          `${p.name} (\`${p.path}\`)`,
          ms(p.normal.ttfb),
          ms(p.normal.content),
          ms(p.normal.hydrated),
          ms(p.slow.ttfb),
          ms(p.slow.content),
          ms(p.slow.hydrated),
          ms(p.requests),
        ].join(" | "),
      )
      .map((row) => `| ${row} |`),
  ].join("\n");
}

/**
 * The first visit of each page after a quiet time, next to the usual ones. It does not say the
 * server slept: the first byte is as quick then (the shell of the page is sent at once), and someone
 * may have visited in between. Vercel's metrics tell, by the id of the request.
 */
export function renderColdTable(pages: readonly ColdResult[]): string {
  return [
    "| Page | Vu par | Contenu, 1re visite | Interactive, 1re visite | Contenu à chaud | Interactive à chaud | Requête Vercel |",
    "|---|---|---:|---:|---:|---:|---|",
    ...pages.map((p) => {
      const viewer = { player: "joueur", visitor: "visiteur" }[p.viewer ?? ""] ?? "n/d";
      const times = [p.first.content, p.first.hydrated, p.warm.content, p.warm.hydrated].map(ms);
      const cells = [`${p.name} (\`${p.path}\`)`, viewer, ...times, p.requestId ?? "n/d"];
      return `| ${cells.join(" | ")} |`;
    }),
  ].join("\n");
}
