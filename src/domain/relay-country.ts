import { NATIONS } from "./nation";
import { plain } from "./start-list-import";

const byCode = new Map(NATIONS.map((c) => [c.code, c]));
const byEnglish = new Map(NATIONS.map((c) => [plain(c.en), c]));

/**
 * The country code of a relay line: the code of the PDF when it is one we know, else the one of
 * the English name ("United States" → "USA"). Null when neither is known: never guessed.
 */
export function relayCountryCode(code: string | null, nameAsWritten: string): string | null {
  const wanted = (code ?? "").trim().toUpperCase();
  if (byCode.has(wanted)) return wanted;
  return byEnglish.get(plain(nameAsWritten))?.code ?? null;
}

/** The French name a team created by the import gets ("USA" → "États-Unis"). */
export function relayTeamName(code: string): string | null {
  return byCode.get(code)?.name ?? null;
}

/** The answer that leaves a relay team out of the program. */
export const COUNTRY_SKIP = "skip";
