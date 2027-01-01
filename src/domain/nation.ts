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

/** The rest of the member federations, for a start list: never proposed to a player. */
const REST: Nation[] = [
  { code: "AFG", name: "Afghanistan" },
  { code: "AIA", name: "Anguilla" },
  { code: "ALB", name: "Albanie" },
  { code: "ANA", name: "Athlètes neutres autorisés" },
  { code: "AND", name: "Andorre" },
  { code: "ANG", name: "Angola" },
  { code: "ANT", name: "Antigua-et-Barbuda" },
  { code: "ART", name: "Équipe des réfugiés" },
  { code: "ARU", name: "Aruba" },
  { code: "ASA", name: "Samoa américaines" },
  { code: "BAN", name: "Bangladesh" },
  { code: "BEN", name: "Bénin" },
  { code: "BER", name: "Bermudes" },
  { code: "BHU", name: "Bhoutan" },
  { code: "BIH", name: "Bosnie-Herzégovine" },
  { code: "BIZ", name: "Belize" },
  { code: "BOL", name: "Bolivie" },
  { code: "BRU", name: "Brunei" },
  { code: "CAF", name: "République centrafricaine" },
  { code: "CAM", name: "Cambodge" },
  { code: "CAY", name: "Îles Caïmans" },
  { code: "CGO", name: "Congo" },
  { code: "CHA", name: "Tchad" },
  { code: "COD", name: "République démocratique du Congo" },
  { code: "COK", name: "Îles Cook" },
  { code: "COM", name: "Comores" },
  { code: "CPV", name: "Cap-Vert" },
  { code: "ESA", name: "Salvador" },
  { code: "FIJ", name: "Fidji" },
  { code: "FSM", name: "Micronésie" },
  { code: "GAB", name: "Gabon" },
  { code: "GBS", name: "Guinée-Bissau" },
  { code: "GEQ", name: "Guinée équatoriale" },
  { code: "GIB", name: "Gibraltar" },
  { code: "GUI", name: "Guinée" },
  { code: "GUM", name: "Guam" },
  { code: "GUY", name: "Guyana" },
  { code: "HAI", name: "Haïti" },
  { code: "HKG", name: "Hong Kong" },
  { code: "HON", name: "Honduras" },
  { code: "INA", name: "Indonésie" },
  { code: "IRQ", name: "Irak" },
  { code: "ISV", name: "Îles Vierges américaines" },
  { code: "JOR", name: "Jordanie" },
  { code: "KGZ", name: "Kirghizistan" },
  { code: "KIR", name: "Kiribati" },
  { code: "KOS", name: "Kosovo" },
  { code: "LAO", name: "Laos" },
  { code: "LBA", name: "Libye" },
  { code: "LBN", name: "Liban" },
  { code: "LES", name: "Lesotho" },
  { code: "LIE", name: "Liechtenstein" },
  { code: "MAC", name: "Macao" },
  { code: "MAD", name: "Madagascar" },
  { code: "MAS", name: "Malaisie" },
  { code: "MAW", name: "Malawi" },
  { code: "MDV", name: "Maldives" },
  { code: "MGL", name: "Mongolie" },
  { code: "MHL", name: "Îles Marshall" },
  { code: "MKD", name: "Macédoine du Nord" },
  { code: "MLI", name: "Mali" },
  { code: "MLT", name: "Malte" },
  { code: "MNT", name: "Montserrat" },
  { code: "MON", name: "Monaco" },
  { code: "MOZ", name: "Mozambique" },
  { code: "MRI", name: "Maurice" },
  { code: "MTN", name: "Mauritanie" },
  { code: "MYA", name: "Birmanie" },
  { code: "NCA", name: "Nicaragua" },
  { code: "NEP", name: "Népal" },
  { code: "NFI", name: "Île Norfolk" },
  { code: "NIG", name: "Niger" },
  { code: "NMI", name: "Îles Mariannes du Nord" },
  { code: "NRU", name: "Nauru" },
  { code: "OMA", name: "Oman" },
  { code: "PAR", name: "Paraguay" },
  { code: "PLE", name: "Palestine" },
  { code: "PLW", name: "Palaos" },
  { code: "PNG", name: "Papouasie-Nouvelle-Guinée" },
  { code: "PRK", name: "Corée du Nord" },
  { code: "PYF", name: "Polynésie française" },
  { code: "RUS", name: "Russie" },
  { code: "RWA", name: "Rwanda" },
  { code: "SAM", name: "Samoa" },
  { code: "SEY", name: "Seychelles" },
  { code: "SGP", name: "Singapour" },
  { code: "SKN", name: "Saint-Christophe-et-Niévès" },
  { code: "SLE", name: "Sierra Leone" },
  { code: "SMR", name: "Saint-Marin" },
  { code: "SOL", name: "Îles Salomon" },
  { code: "SOM", name: "Somalie" },
  { code: "SSD", name: "Soudan du Sud" },
  { code: "STP", name: "Sao Tomé-et-Principe" },
  { code: "SUR", name: "Suriname" },
  { code: "SWZ", name: "Eswatini" },
  { code: "TCA", name: "Îles Turques-et-Caïques" },
  { code: "TGA", name: "Tonga" },
  { code: "TKM", name: "Turkménistan" },
  { code: "TLS", name: "Timor oriental" },
  { code: "TOG", name: "Togo" },
  { code: "TPE", name: "Taipei chinois" },
  { code: "TUV", name: "Tuvalu" },
  { code: "UAE", name: "Émirats arabes unis" },
  { code: "VAN", name: "Vanuatu" },
  { code: "VIE", name: "Viêt Nam" },
  { code: "VIN", name: "Saint-Vincent-et-les-Grenadines" },
  { code: "YEM", name: "Yémen" },
];

/** Other codes a document writes for one of them: Lebanon, the refugees and the neutrals (IOC). */
const OTHER_CODES = ["LIB", "EOR", "AIN"];

const byName = (a: Nation, b: Nation) => a.name.localeCompare(b.name, "fr");

/** Every nation a player can choose, by French name. */
export const NATIONS: readonly Nation[] = [...RELAY_COUNTRY_CHOICES, ...OTHERS].sort(byName);

/** Every nation of athletics an athlete can run for, by French name. */
export const ALL_NATIONS: readonly Nation[] = [...NATIONS, ...REST].sort(byName);

const CODES = new Set([...ALL_NATIONS.map((n) => n.code), ...OTHER_CODES]);

/** True for the code of a nation, never for any three capitals (« DER », « ALI »). */
export const isNationCode = (code: string): boolean => CODES.has(code);

/** The French name of a country code; the code itself when it is not a nation we know. */
export function nationName(code: string): string {
  return ALL_NATIONS.find((n) => n.code === code)?.name ?? code;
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
