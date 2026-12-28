/** A query parameter given once or several times (`?competition=a&competition=b`), as a list. */
export const paramList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** A query parameter given once, or undefined (missing or repeated). */
export const paramText = (value: string | string[] | undefined): string | undefined =>
  typeof value === "string" ? value : undefined;

/**
 * The query parameters given once: a page that reads text drops the repeated ones (`?q=a&q=b`,
 * #2892), which Next gives as a list whatever the page declares.
 */
export const singleParams = <T extends Record<string, unknown>>(search: T): T =>
  Object.fromEntries(Object.entries(search).filter(([, value]) => typeof value === "string")) as T;
