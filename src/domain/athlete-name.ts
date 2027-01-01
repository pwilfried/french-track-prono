/** A surname printed in capitals: « DUPONT », « O'DRUSKAN », « McDONALD »; an initial is not one. */
const isCapitals = (word: string) =>
  /\p{Lu}.*\p{Lu}/u.test(word) && !/\p{Ll}/u.test(word.replace(/^(?:Mc|Mac)(?=\p{Lu})/u, ""));
/** « van den », « de »: written small before a surname. */
const isParticle = (word: string) => /^\p{Ll}[\p{Ll}'’]*$/u.test(word);

const capitalised = (word: string) =>
  word
    .replace(/^Mc|^Mac|^MC(?=\p{Lu}{2})/u, (prefix) => `${prefix.toLowerCase()}|`)
    .split(/([-'’|])/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("")
    .replace("|", "");

/** The words of a name cut into its surname in capitals (small words before it included) and the rest. */
function cut(name: string): { before: string[]; surname: string[]; after: string[] } | null {
  const words = name.trim().split(/\s+/);
  let start = words.findIndex(isCapitals);
  if (start < 0) return null;
  let end = start;
  while (end < words.length && isCapitals(words[end]!)) end += 1;
  while (start > 0 && isParticle(words[start - 1]!)) start -= 1;
  return {
    before: words.slice(0, start),
    surname: words.slice(start, end),
    after: words.slice(end),
  };
}

/**
 * A name as the catalogue writes it, « First Last » (#2921): start lists print « LAST First », the
 * surname in capitals. Only the capitals tell them apart: a name without any, or all in capitals,
 * stays as printed.
 */
export function firstLast(name: string): string {
  const parts = cut(name);
  if (!parts || isOrderUnknown(name)) return name;
  const surname = parts.surname.map((word) => (isParticle(word) ? word : capitalised(word)));
  return [...parts.before, ...parts.after, ...surname].join(" ");
}

/** The surname a name prints in capitals, particles included; null when its order is unknown. */
export function printedSurname(name: string): string | null {
  return isOrderUnknown(name) ? null : (cut(name)?.surname.join(" ") ?? null);
}

/** All in capitals: nothing tells the first name from the surname, the admin looks at it. */
export function isOrderUnknown(name: string): boolean {
  const parts = cut(name);
  return parts !== null && parts.before.length + parts.after.length === 0;
}
