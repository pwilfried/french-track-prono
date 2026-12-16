/**
 * Words a name shown to other players may not contain (moderation decided by the owner, #277 and
 * #278): common insults, names that would look official, and links. Used for public league names,
 * pseudos and clubs typed by hand. Whole words; stems also cover their endings ("officielle",
 * "enculés"). The database keeps the same list (is_banned_name).
 */
const BANNED_WORDS = [
  "con",
  "cons",
  "pd",
  "fdp",
  "ntm",
  "ffa",
  "www",
  "http",
  "https",
  "pute",
  "putes",
];
const BANNED_STEMS = ["officiel", "connard", "encul", "salop", "merde", "niqu", "batard"];
const LINK = /[a-z0-9-]+\.(com|fr|net|org|io|be|ch|info|bet)\b/;

/**
 * Latin letters, accents included (Basic Latin, Latin-1 Supplement, Latin Extended-A), as a
 * character class body (#1762). A look-alike from another script (Cyrillic « о », Greek « ο »,
 * mathematical letters) is not in it, so it cannot dodge the banned words.
 */
export const LATIN_LETTERS = "A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u017F";
/** The emoji a name may hold: symbols, dingbats, arrows and stars, flags, pictographs. */
export const NAME_EMOJI =
  "\\u2300-\\u23FF\\u2600-\\u27BF\\u2B00-\\u2BFF\\u{1F1E6}-\\u{1F1FF}\\u{1F300}-\\u{1FAFF}";
/**
 * Every character a name shown to others may hold (#1762): printable ASCII, Latin-1 and Latin
 * Extended-A without the no-break space and the soft hyphen, the curly apostrophe and the emoji.
 * No control, invisible or bidirectional character, no letter of another script. The database
 * keeps the same set (is_banned_name).
 */
const READABLE = new RegExp(
  `^[\\u0020-\\u007E\\u00A1-\\u00AC\\u00AE-\\u017F\\u2019${NAME_EMOJI}]*$`,
  "u",
);

/** True when every character of a name can be read, and checked against the banned words. */
export function isReadableName(input: string): boolean {
  return READABLE.test(input);
}

/**
 * True when a name contains a banned word, whatever its case, accents or spacing, or a character
 * that would hide one (#1762).
 */
export function isBannedName(input: string): boolean {
  if (!isReadableName(input)) return true;
  // Words glued in camel case ("SuperConnard") are read apart.
  const plain = input
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  if (LINK.test(plain)) return true;
  // Letters typed apart ("F F A") are read as one word.
  const words = plain
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .reduce<string[]>((acc, token, i, all) => {
      const glued = token.length === 1 && i > 0 && all[i - 1]!.length === 1;
      if (glued) acc[acc.length - 1] += token;
      else acc.push(token);
      return acc;
    }, []);
  return words.some(
    (w) => BANNED_WORDS.includes(w) || BANNED_STEMS.some((stem) => w.startsWith(stem)),
  );
}
