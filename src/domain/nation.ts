import { plain } from "./start-list-import";

/** A country as athletics writes it: its three-letter code, its French name, its English one. */
export type Nation = { code: string; name: string; en: string };

const ALL: Nation[] = [
  { code: "ALG", en: "Algeria", name: "Algérie" },
  { code: "ARG", en: "Argentina", name: "Argentine" },
  { code: "ARM", en: "Armenia", name: "Arménie" },
  { code: "AUS", en: "Australia", name: "Australie" },
  { code: "AUT", en: "Austria", name: "Autriche" },
  { code: "AZE", en: "Azerbaijan", name: "Azerbaïdjan" },
  { code: "BAH", en: "Bahamas", name: "Bahamas" },
  { code: "BAR", en: "Barbados", name: "Barbade" },
  { code: "BDI", en: "Burundi", name: "Burundi" },
  { code: "BEL", en: "Belgium", name: "Belgique" },
  { code: "BLR", en: "Belarus", name: "Biélorussie" },
  { code: "BOT", en: "Botswana", name: "Botswana" },
  { code: "BRA", en: "Brazil", name: "Brésil" },
  { code: "BRN", en: "Bahrain", name: "Bahreïn" },
  { code: "BUL", en: "Bulgaria", name: "Bulgarie" },
  { code: "BUR", en: "Burkina Faso", name: "Burkina Faso" },
  { code: "CAN", en: "Canada", name: "Canada" },
  { code: "CHI", en: "Chile", name: "Chili" },
  { code: "CHN", en: "China", name: "Chine" },
  { code: "CIV", en: "Côte d'Ivoire", name: "Côte d'Ivoire" },
  { code: "CMR", en: "Cameroon", name: "Cameroun" },
  { code: "COL", en: "Colombia", name: "Colombie" },
  { code: "CRC", en: "Costa Rica", name: "Costa Rica" },
  { code: "CRO", en: "Croatia", name: "Croatie" },
  { code: "CUB", en: "Cuba", name: "Cuba" },
  { code: "CYP", en: "Cyprus", name: "Chypre" },
  { code: "CZE", en: "Czech Republic", name: "République tchèque" },
  { code: "DEN", en: "Denmark", name: "Danemark" },
  { code: "DJI", en: "Djibouti", name: "Djibouti" },
  { code: "DMA", en: "Dominica", name: "Dominique" },
  { code: "DOM", en: "Dominican Republic", name: "République dominicaine" },
  { code: "ECU", en: "Ecuador", name: "Équateur" },
  { code: "EGY", en: "Egypt", name: "Égypte" },
  { code: "ERI", en: "Eritrea", name: "Érythrée" },
  { code: "ESP", en: "Spain", name: "Espagne" },
  { code: "EST", en: "Estonia", name: "Estonie" },
  { code: "ETH", en: "Ethiopia", name: "Éthiopie" },
  { code: "FIN", en: "Finland", name: "Finlande" },
  { code: "FRA", en: "France", name: "France" },
  { code: "GAM", en: "Gambia", name: "Gambie" },
  { code: "GBR", en: "Great Britain", name: "Grande-Bretagne" },
  { code: "GEO", en: "Georgia", name: "Géorgie" },
  { code: "GER", en: "Germany", name: "Allemagne" },
  { code: "GHA", en: "Ghana", name: "Ghana" },
  { code: "GRE", en: "Greece", name: "Grèce" },
  { code: "GRN", en: "Grenada", name: "Grenade" },
  { code: "GUA", en: "Guatemala", name: "Guatemala" },
  { code: "HUN", en: "Hungary", name: "Hongrie" },
  { code: "IND", en: "India", name: "Inde" },
  { code: "IRI", en: "Iran", name: "Iran" },
  { code: "IRL", en: "Ireland", name: "Irlande" },
  { code: "ISL", en: "Iceland", name: "Islande" },
  { code: "ISR", en: "Israel", name: "Israël" },
  { code: "ITA", en: "Italy", name: "Italie" },
  { code: "IVB", en: "British Virgin Islands", name: "Îles Vierges britanniques" },
  { code: "JAM", en: "Jamaica", name: "Jamaïque" },
  { code: "JPN", en: "Japan", name: "Japon" },
  { code: "KAZ", en: "Kazakhstan", name: "Kazakhstan" },
  { code: "KEN", en: "Kenya", name: "Kenya" },
  { code: "KOR", en: "South Korea", name: "Corée du Sud" },
  { code: "KSA", en: "Saudi Arabia", name: "Arabie saoudite" },
  { code: "KUW", en: "Kuwait", name: "Koweït" },
  { code: "LAT", en: "Latvia", name: "Lettonie" },
  { code: "LBR", en: "Liberia", name: "Liberia" },
  { code: "LCA", en: "Saint Lucia", name: "Sainte-Lucie" },
  { code: "LTU", en: "Lithuania", name: "Lituanie" },
  { code: "LUX", en: "Luxembourg", name: "Luxembourg" },
  { code: "MAR", en: "Morocco", name: "Maroc" },
  { code: "MDA", en: "Moldova", name: "Moldavie" },
  { code: "MEX", en: "Mexico", name: "Mexique" },
  { code: "MNE", en: "Montenegro", name: "Monténégro" },
  { code: "NAM", en: "Namibia", name: "Namibie" },
  { code: "NED", en: "Netherlands", name: "Pays-Bas" },
  { code: "NGR", en: "Nigeria", name: "Nigeria" },
  { code: "NOR", en: "Norway", name: "Norvège" },
  { code: "NZL", en: "New Zealand", name: "Nouvelle-Zélande" },
  { code: "PAK", en: "Pakistan", name: "Pakistan" },
  { code: "PAN", en: "Panama", name: "Panama" },
  { code: "PER", en: "Peru", name: "Pérou" },
  { code: "PHI", en: "Philippines", name: "Philippines" },
  { code: "POL", en: "Poland", name: "Pologne" },
  { code: "POR", en: "Portugal", name: "Portugal" },
  { code: "PUR", en: "Puerto Rico", name: "Porto Rico" },
  { code: "QAT", en: "Qatar", name: "Qatar" },
  { code: "ROU", en: "Romania", name: "Roumanie" },
  { code: "RSA", en: "South Africa", name: "Afrique du Sud" },
  { code: "SEN", en: "Senegal", name: "Sénégal" },
  { code: "SLO", en: "Slovenia", name: "Slovénie" },
  { code: "SRB", en: "Serbia", name: "Serbie" },
  { code: "SRI", en: "Sri Lanka", name: "Sri Lanka" },
  { code: "SUD", en: "Sudan", name: "Soudan" },
  { code: "SUI", en: "Switzerland", name: "Suisse" },
  { code: "SVK", en: "Slovakia", name: "Slovaquie" },
  { code: "SWE", en: "Sweden", name: "Suède" },
  { code: "SYR", en: "Syria", name: "Syrie" },
  { code: "TAN", en: "Tanzania", name: "Tanzanie" },
  { code: "THA", en: "Thailand", name: "Thaïlande" },
  { code: "TJK", en: "Tajikistan", name: "Tadjikistan" },
  { code: "TTO", en: "Trinidad and Tobago", name: "Trinité-et-Tobago" },
  { code: "TUN", en: "Tunisia", name: "Tunisie" },
  { code: "TUR", en: "Turkey", name: "Turquie" },
  { code: "UGA", en: "Uganda", name: "Ouganda" },
  { code: "UKR", en: "Ukraine", name: "Ukraine" },
  { code: "URU", en: "Uruguay", name: "Uruguay" },
  { code: "USA", en: "United States", name: "États-Unis" },
  { code: "UZB", en: "Uzbekistan", name: "Ouzbékistan" },
  { code: "VEN", en: "Venezuela", name: "Venezuela" },
  { code: "ZAM", en: "Zambia", name: "Zambie" },
  { code: "ZIM", en: "Zimbabwe", name: "Zimbabwe" },
];

/**
 * Every nation a player or the admin can choose, by French name: the one list of the app, relay
 * teams of a start list included (#3080).
 */
export const NATIONS: readonly Nation[] = ALL.sort((a, b) => a.name.localeCompare(b.name, "fr"));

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
