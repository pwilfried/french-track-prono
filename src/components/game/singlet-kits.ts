/** How the colours of a singlet are laid out: a chest band, a diagonal sash, side panels, plain. */
export type SingletPattern = "band" | "diag" | "side" | "plain";

/** An athlete's singlet in the colours of their country (#1456), from its flag. */
export type SingletKit = {
  /** The body of the singlet. */
  base: string;
  /** The band, the sash or the left panel. */
  stripe: string;
  /** The thin line under the band, or the right panel. */
  edge: string;
  pattern: SingletPattern;
};

function kit(base: string, stripe: string, edge: string, pattern: SingletPattern): SingletKit {
  return { base, stripe, edge, pattern };
}

/** The singlets by IOC code (the code of athletics results), from the Manager mockup (#1440). */
export const SINGLET_KITS: Readonly<Record<string, SingletKit>> = {
  ALG: kit("#FFFFFF", "#006233", "#D21034", "diag"),
  AUS: kit("#00843D", "#FFCD00", "#00843D", "band"),
  BAH: kit("#00778B", "#FFC72C", "#111214", "diag"),
  BEL: kit("#111214", "#FDDA24", "#EF3340", "band"),
  BOT: kit("#75AADB", "#111214", "#FFFFFF", "band"),
  BRA: kit("#FEDD00", "#009739", "#FEDD00", "diag"),
  CAN: kit("#D80621", "#FFFFFF", "#D80621", "band"),
  CHN: kit("#DE2910", "#FFDE00", "#DE2910", "band"),
  CIV: kit("#F77F00", "#FFFFFF", "#009E60", "side"),
  CUB: kit("#002A8F", "#FFFFFF", "#CF142B", "diag"),
  DEN: kit("#C8102E", "#FFFFFF", "#C8102E", "band"),
  ESP: kit("#AA151B", "#F1BF00", "#AA151B", "band"),
  ETH: kit("#078930", "#FCDD09", "#DA121A", "band"),
  FIN: kit("#FFFFFF", "#002F6C", "#002F6C", "band"),
  FRA: kit("#0055A4", "#FFFFFF", "#EF4135", "band"),
  GBR: kit("#012169", "#FFFFFF", "#C8102E", "band"),
  GER: kit("#111214", "#DD0000", "#FFCE00", "band"),
  GHA: kit("#006B3F", "#FCD116", "#CE1126", "band"),
  GRE: kit("#0D5EAF", "#FFFFFF", "#0D5EAF", "band"),
  IRL: kit("#169B62", "#FFFFFF", "#FF883E", "side"),
  ITA: kit("#0064AA", "#FFFFFF", "#0064AA", "band"),
  JAM: kit("#111214", "#FED100", "#009B3A", "diag"),
  JPN: kit("#FFFFFF", "#BC002D", "#BC002D", "band"),
  KEN: kit("#BB0000", "#111214", "#006600", "band"),
  MAR: kit("#C1272D", "#006233", "#C1272D", "band"),
  NED: kit("#F36C21", "#FFFFFF", "#21468B", "band"),
  NGR: kit("#008751", "#FFFFFF", "#008751", "side"),
  NOR: kit("#BA0C2F", "#FFFFFF", "#00205B", "band"),
  NZL: kit("#111214", "#FFFFFF", "#111214", "band"),
  POL: kit("#FFFFFF", "#DC143C", "#DC143C", "band"),
  POR: kit("#DA291C", "#046A38", "#DA291C", "diag"),
  RSA: kit("#007749", "#FFB81C", "#001489", "diag"),
  SEN: kit("#00853F", "#FDEF42", "#E31B23", "side"),
  SUI: kit("#DA291C", "#FFFFFF", "#DA291C", "band"),
  SWE: kit("#006AA7", "#FECC00", "#006AA7", "band"),
  TTO: kit("#DA1A35", "#111214", "#FFFFFF", "diag"),
  TUN: kit("#E70013", "#FFFFFF", "#E70013", "band"),
  UGA: kit("#111214", "#FCDC04", "#D90000", "band"),
  UKR: kit("#0057B7", "#FFD700", "#0057B7", "band"),
  USA: kit("#0A3161", "#FFFFFF", "#B31942", "band"),
};

/** A country without a singlet yet: plain grey blue, so it never passes for another country. */
export const NEUTRAL_KIT: SingletKit = kit("#7E93B8", "#7E93B8", "#7E93B8", "plain");

/** The singlet of a country, from its IOC code; the neutral one when the code is unknown. */
export function kitOf(country: string | null | undefined): SingletKit {
  const code = (country ?? "").trim().toUpperCase();
  return Object.hasOwn(SINGLET_KITS, code) ? SINGLET_KITS[code] : NEUTRAL_KIT;
}
