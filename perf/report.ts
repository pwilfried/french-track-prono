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
