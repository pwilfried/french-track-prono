import { plain } from "./start-list-import";

/** Nations of the relays: the code of the PDF, the English name it may write, the French name of the base. */
const COUNTRIES: { code: string; en: string; fr: string }[] = [
  { code: "AUS", en: "Australia", fr: "Australie" },
  { code: "BEL", en: "Belgium", fr: "Belgique" },
  { code: "BRA", en: "Brazil", fr: "Brésil" },
  { code: "CAN", en: "Canada", fr: "Canada" },
  { code: "CHN", en: "China", fr: "Chine" },
  { code: "CUB", en: "Cuba", fr: "Cuba" },
  { code: "CZE", en: "Czech Republic", fr: "République tchèque" },
  { code: "DEN", en: "Denmark", fr: "Danemark" },
  { code: "ESP", en: "Spain", fr: "Espagne" },
  { code: "ETH", en: "Ethiopia", fr: "Éthiopie" },
  { code: "FRA", en: "France", fr: "France" },
  { code: "GBR", en: "Great Britain", fr: "Grande-Bretagne" },
  { code: "GER", en: "Germany", fr: "Allemagne" },
  { code: "GRE", en: "Greece", fr: "Grèce" },
  { code: "ITA", en: "Italy", fr: "Italie" },
  { code: "JAM", en: "Jamaica", fr: "Jamaïque" },
  { code: "JPN", en: "Japan", fr: "Japon" },
  { code: "KEN", en: "Kenya", fr: "Kenya" },
  { code: "NED", en: "Netherlands", fr: "Pays-Bas" },
  { code: "NGR", en: "Nigeria", fr: "Nigeria" },
  { code: "NOR", en: "Norway", fr: "Norvège" },
  { code: "POL", en: "Poland", fr: "Pologne" },
  { code: "POR", en: "Portugal", fr: "Portugal" },
  { code: "RSA", en: "South Africa", fr: "Afrique du Sud" },
  { code: "SUI", en: "Switzerland", fr: "Suisse" },
  { code: "SWE", en: "Sweden", fr: "Suède" },
  { code: "TTO", en: "Trinidad and Tobago", fr: "Trinité-et-Tobago" },
  { code: "UKR", en: "Ukraine", fr: "Ukraine" },
  { code: "USA", en: "United States", fr: "États-Unis" },
];

const byCode = new Map(COUNTRIES.map((c) => [c.code, c]));
const byEnglish = new Map(COUNTRIES.map((c) => [plain(c.en), c]));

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
  return byCode.get(code)?.fr ?? null;
}

/** The nations a relay country can be chosen among: code and French name. */
export const RELAY_COUNTRY_CHOICES = COUNTRIES.map(({ code, fr }) => ({ code, name: fr }));

/** The answer that leaves a relay team out of the program. */
export const COUNTRY_SKIP = "skip";
