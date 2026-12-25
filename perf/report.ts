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
export type ColdResult = { name: string; path: string; first: Timings; warm: Timings };

/**
 * Whether the first visit really woke the server function up. A quiet time does not prove it:
 * anyone may have visited in between. Starting a function adds most of a second to the first byte
 * (815 to 997 ms against 18 to 43 ms in Vercel's metrics, 25 Dec 2026), a warm one far less than
 * WAKE_UP_MS.
 */
const WAKE_UP_MS = 300;
export function wokeUp({ first, warm }: ColdResult): boolean {
  return first.ttfb !== null && warm.ttfb !== null && first.ttfb - warm.ttfb >= WAKE_UP_MS;
}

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

/** The first visit of each page next to the usual ones; not called cold when nothing woke up. */
export function renderColdTable(pages: readonly ColdResult[]): string {
  return [
    "| Page | TTFB à froid | Contenu à froid | Interactive à froid | TTFB à chaud | Contenu à chaud | Interactive à chaud | Serveur endormi |",
    "|---|---:|---:|---:|---:|---:|---:|---|",
    ...pages.map((p) => {
      const cold = wokeUp(p);
      const first = [p.first.ttfb, p.first.content, p.first.hydrated].map((value) =>
        cold ? ms(value) : `(${ms(value)})`,
      );
      const warm = [p.warm.ttfb, p.warm.content, p.warm.hydrated].map(ms);
      const cells = [`${p.name} (\`${p.path}\`)`, ...first, ...warm, cold ? "oui" : "pas sûr"];
      return `| ${cells.join(" | ")} |`;
    }),
  ].join("\n");
}
