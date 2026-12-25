import { RELAY_COUNTRY_CHOICES } from "./relay-country";
import { plain } from "./start-list-import";

/** A country as athletics writes it: its three-letter code and its French name. */
export type Nation = { code: string; name: string };

/** The other nations seen on championship podiums, besides those of the relays. */
const OTHERS: Nation[] = [
  { code: "ALG", name: "Algérie" },
  { code: "ARG", name: "Argentine" },
  { code: "ARM", name: "Arménie" },
  { code: "AUT", name: "Autriche" },
  { code: "AZE", name: "Azerbaïdjan" },
  { code: "BAH", name: "Bahamas" },
  { code: "BAR", name: "Barbade" },
  { code: "BDI", name: "Burundi" },
  { code: "BLR", name: "Biélorussie" },
  { code: "BOT", name: "Botswana" },
  { code: "BRN", name: "Bahreïn" },
  { code: "BUL", name: "Bulgarie" },
  { code: "BUR", name: "Burkina Faso" },
  { code: "CHI", name: "Chili" },
  { code: "CIV", name: "Côte d'Ivoire" },
  { code: "CMR", name: "Cameroun" },
  { code: "COL", name: "Colombie" },
  { code: "CRC", name: "Costa Rica" },
  { code: "CRO", name: "Croatie" },
  { code: "CYP", name: "Chypre" },
  { code: "DJI", name: "Djibouti" },
  { code: "DMA", name: "Dominique" },
  { code: "DOM", name: "République dominicaine" },
  { code: "ECU", name: "Équateur" },
  { code: "EGY", name: "Égypte" },
  { code: "ERI", name: "Érythrée" },
  { code: "EST", name: "Estonie" },
  { code: "FIN", name: "Finlande" },
  { code: "GAM", name: "Gambie" },
  { code: "GEO", name: "Géorgie" },
  { code: "GHA", name: "Ghana" },
  { code: "GRN", name: "Grenade" },
  { code: "GUA", name: "Guatemala" },
  { code: "HUN", name: "Hongrie" },
  { code: "IND", name: "Inde" },
  { code: "IRI", name: "Iran" },
  { code: "IRL", name: "Irlande" },
  { code: "ISL", name: "Islande" },
  { code: "ISR", name: "Israël" },
  { code: "IVB", name: "Îles Vierges britanniques" },
  { code: "KAZ", name: "Kazakhstan" },
  { code: "KOR", name: "Corée du Sud" },
  { code: "KSA", name: "Arabie saoudite" },
  { code: "KUW", name: "Koweït" },
  { code: "LAT", name: "Lettonie" },
  { code: "LBR", name: "Liberia" },
  { code: "LCA", name: "Sainte-Lucie" },
  { code: "LTU", name: "Lituanie" },
  { code: "LUX", name: "Luxembourg" },
  { code: "MAR", name: "Maroc" },
  { code: "MDA", name: "Moldavie" },
  { code: "MEX", name: "Mexique" },
  { code: "MNE", name: "Monténégro" },
  { code: "NAM", name: "Namibie" },
  { code: "NZL", name: "Nouvelle-Zélande" },
  { code: "PAK", name: "Pakistan" },
  { code: "PAN", name: "Panama" },
  { code: "PER", name: "Pérou" },
  { code: "PHI", name: "Philippines" },
  { code: "PUR", name: "Porto Rico" },
  { code: "QAT", name: "Qatar" },
  { code: "ROU", name: "Roumanie" },
  { code: "SEN", name: "Sénégal" },
  { code: "SLO", name: "Slovénie" },
  { code: "SRB", name: "Serbie" },
  { code: "SRI", name: "Sri Lanka" },
  { code: "SUD", name: "Soudan" },
  { code: "SVK", name: "Slovaquie" },
  { code: "SYR", name: "Syrie" },
  { code: "TAN", name: "Tanzanie" },
  { code: "THA", name: "Thaïlande" },
  { code: "TJK", name: "Tadjikistan" },
  { code: "TUN", name: "Tunisie" },
  { code: "TUR", name: "Turquie" },
  { code: "UGA", name: "Ouganda" },
  { code: "URU", name: "Uruguay" },
  { code: "UZB", name: "Ouzbékistan" },
  { code: "VEN", name: "Venezuela" },
  { code: "ZAM", name: "Zambie" },
  { code: "ZIM", name: "Zimbabwe" },
];

/** Every nation a player can choose, by French name. */
export const NATIONS: readonly Nation[] = [...RELAY_COUNTRY_CHOICES, ...OTHERS].sort((a, b) =>
  a.name.localeCompare(b.name, "fr"),
);

/** The French name of a country code; the code itself when it is not a nation we know. */
export function nationName(code: string): string {
  return NATIONS.find((n) => n.code === code)?.name ?? code;
}

/**
 * The codes of the nations a typed text names: its code, or a French name holding a word that
 * starts with it (« jam », « états », « sud »). Nothing under two letters: it would match half
 * of them.
 */
export function nationCodesMatching(text: string): string[] {
  const wanted = plain(text);
  if (wanted.length < 2) return [];
  return NATIONS.filter(
    (n) =>
      plain(n.code) === wanted ||
      plain(n.name).startsWith(wanted) ||
      plain(n.name)
        .split(/[\s'-]+/)
        .some((word) => word.startsWith(wanted)),
  ).map((n) => n.code);
}
