// Every visible UI string lives here (French only in v1, no i18n library).

import type { CancelReason, Cancellation } from "@/domain/event-cancellation";
import type { AdminActionKind } from "@/domain/admin-log";
import type { EventGender } from "@/domain/event";
import type { Animal } from "@/domain/band";
import { eventLabel, keepUnits } from "@/domain/event-label";
import { valuedJokerOf, type JokerValues, type ValuedJoker } from "@/domain/joker-values";
import type { ThresholdSense } from "@/domain/manager-bench";
import { MANAGER_JOKER_EXAMPLE } from "@/domain/manager-jokers";
import { seasonRounds } from "@/domain/manager-schedule";
import type { ManagerFamily } from "@/domain/manager-rules";
import type { PlayerFilter } from "@/domain/player-search";
import type { ReportDecision, ReportKind } from "@/domain/report-queue";
import type { PodiumGap } from "@/domain/podium-gap";
import type { PseudoReportReason } from "@/domain/pseudo-report";
import type { SuspensionLength } from "@/domain/player-suspension";
import { MAX_START_LIST } from "@/domain/start-list";

/** « 1er », « 2e »… */
const ordinal = (rank: number) => (rank === 1 ? "1er" : `${rank}e`);
/** A place, feminine: « 1re », « 2e ». */
const place = (rank: number) => (rank === 1 ? "1re" : `${rank}e`);
/** A final without any finisher is cancelled rather than entered (#2382). */
const NOBODY_RANKED_HINT = "Aucun classé ? Annule plutôt l'épreuve.";
/** « A », « A et B », « A, B et C ». */
const namesFr = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
/** « Camille Exemple, une femme »: the sex only when it teaches something (#3343). */
const withSex = (name: string, sex: "F" | "M" | null) =>
  sex ? `${name}, ${sex === "F" ? "une femme" : "un homme"}` : name;
/** When the last evening with points was, for « Toi et tes potes » (#1451). */
const EVENING = { tonight: "ce soir", yesterday: "hier soir", earlier: "à la dernière soirée" };
/**
 * Points, written one way everywhere (docs/DESIGN.md, « Points », #706): the short unit
 * « 1 pt / 12 pts » in tight places, the full word « 1 point / 12 points » in sentences. The short
 * unit never wraps away from its number (#939).
 */
const ptsUnit = (n: number) => (Math.abs(n) <= 1 ? "pt" : "pts");
const pts = (n: number) => keepUnits(`${n} ${ptsUnit(n)}`);
/** Points won, signed when positive: « +9 pts », « 0 pt ». */
const gain = (n: number) => (n > 0 ? `+${pts(n)}` : pts(n));
const pointsWord = (n: number) => (Math.abs(n) <= 1 ? "point" : "points");
const points = (n: number) => `${n} ${pointsWord(n)}`;
const eventsCount = (n: number) => `${n} ${n <= 1 ? "épreuve" : "épreuves"}`;
/** « 1 204 »: a whole number, its thousands apart. */
/** The finals still closed (#3145), in the words of the page of a closed final. */
const finalsWaiting = (n: number) =>
  `${n} ${n <= 1 ? "finale ouvre" : "finales ouvrent"} quand les tours précédents sont terminés.`;
/**
 * Who left a podium of mine, and what to do (#3050): « Ana Test est forfait, remplace-la. »,
 * « Ana Test est forfait, Bea Test est non qualifiée : remplace-les. ». Never a health reason.
 * Without a reason (a podium refused before its first save, #3170): « n'est plus dans la liste ».
 */
const podiumGap = (
  gaps: (Pick<PodiumGap, "name"> & Partial<Pick<PodiumGap, "reason">>)[],
  gender: EventGender,
) => {
  const who = gaps.map(({ name, reason }) => {
    if (!reason) return `${name} n'est plus dans la liste`;
    return reason === "withdrawn"
      ? `${name} est forfait`
      : `${name} est non ${gender === "F" ? "qualifiée" : "qualifié"}`;
  });
  if (who.length > 1) return `${who.join(", ")} : remplace-les.`;
  return `${who[0] ?? ""}, ${{ F: "remplace-la", M: "remplace-le", X: "à remplacer" }[gender]}.`;
};
const bigNumber = (n: number) => n.toLocaleString("fr-FR");
const leaguesCount = (n: number) => `${bigNumber(n)} ${n <= 1 ? "ligue" : "ligues"}`;
/** « +11,2 », « −6,4 », « 0 »: one decimal at most, always signed. */
const signedDecimal = (n: number) =>
  `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}`;
const credits = (n: number) => `${n} ${n <= 1 ? "crédit" : "crédits"}`;
/**
 * « 24 h », or « 1er tour 48 h, puis 24 h » when the next rounds last another time (#2509). A
 * league created before may hold several first rounds (`long`): « 2 premiers tours 48 h… » (#2627).
 */
const roundDurations = (first: number, next: number, long = 1) =>
  first === next
    ? `${first} h`
    : `${long === 1 ? "1er tour" : `${long} premiers tours`} ${first} h, puis ${next} h`;

/** The format of a Manager season (#2100): « Aller simple » or « Aller-retour », and what it means. */
const FORMAT_NAME = { 1: "Aller simple", 2: "Aller-retour" } as Record<1 | 2, string>;
const seasonPhrase = (legs: 1 | 2, duelDays: number, bonusDays: number) =>
  `Chacun affronte les autres ${legs === 1 ? "une fois" : "deux fois"} : ${duelDays} journées${bonusDays > 0 ? `, puis ${bonusDays} bonus sans duel` : ""}.`;
/** A number with a decimal comma, as French writes it. */
const decimal = (n: number) => String(n).replace(".", ",");
/** How an event takes its article: « l'heptathlon », « la perche », « le 100 m ». */
const articleOf = (name: string): "elided" | "feminine" | "masculine" => {
  // « hauteur » is not elided, « heptathlon » is: the h is told apart word by word.
  if (/^(?:[aeiouyéèê]|hep|hex)/.test(name)) return "elided";
  return /^(?:marche|perche|hauteur|longueur)/.test(name) ? "feminine" : "masculine";
};
/** « du 100 m haies », « du saut à la perche », « de l'heptathlon ». */
const ofEvent = (event: string) => {
  const name = inSentence(event);
  return `${{ elided: "de l'", feminine: "de la ", masculine: "du " }[articleOf(name)]}${name}`;
};
/** « au 100 m haies », « à la perche », « à l'heptathlon ». */
const atEvent = (event: string) => {
  const name = inSentence(event);
  return `${{ elided: "à l'", feminine: "à la ", masculine: "au " }[articleOf(name)]}${name}`;
};
const athletesCount = (n: number) => `${n} ${n <= 1 ? "athlète" : "athlètes"}`;
const teamsCount = (n: number) => `${n} ${n <= 1 ? "équipe" : "équipes"}`;
/** « sam. 11 juil. à 21:05 », Paris time: when the Manager scores were last computed (#1307). */
const managerRunAt = (iso: string) => {
  const date = new Date(iso);
  const day = date.toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/Paris",
  });
  const time = date.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  });
  return `${day} à ${time}`;
};
const frenchAthletes = (n: number) => `${athletesCount(n)} français`;
const playersCount = (n: number) => `${n} ${n <= 1 ? "joueur" : "joueurs"}`;
/** The months a season can start in (#1225), from July (7). */
const SEASON_MONTHS = ["juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const seasonMonth = (month: number) => SEASON_MONTHS[month - 7] ?? "";
const GENDER = { F: "Femmes", M: "Hommes", X: "Mixte" } as const;

const THE_ANIMAL: Record<Animal, string> = {
  lievre: "le lièvre",
  guepard: "le guépard",
  impala: "l'impala",
  kangourou: "le kangourou",
  chat: "le chat",
  ours: "l'ours",
  renard: "le renard",
};
/** « Premier point aux lancers »: the family of each animal. */
const IN_FAMILY: Record<Animal, string> = {
  lievre: "en demi-fond et fond",
  guepard: "au sprint",
  impala: "aux haies",
  kangourou: "aux sauts horizontaux",
  chat: "aux sauts verticaux",
  ours: "aux lancers",
  renard: "aux épreuves combinées",
};
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** The names of the league jokers (#1090), shared by their cards and the evening card (#1353). */
const LEAGUE_JOKER_NAMES = {
  double: "Double",
  all_or_nothing: "Tout ou rien",
  safety_net: "Filet",
  spy: "Espion",
  outsider: "Outsider",
  sabotage: "Sabotage",
  mirror: "Miroir",
  chrono: "Chrono",
  cocorico: "Cocorico",
};
/** The names of the Manager jokers (#1091), shared by their cards and the history (#2377). */
const MANAGER_JOKER_NAMES = {
  captain: "Capitaine",
  false_start: "Faux départ",
  extended_bench: "Banc élargi",
  coaching: "Coaching",
  home_advantage: "Avantage terrain",
  personal_best: "Record perso",
  scout: "Scout",
  express_transfer: "Transfert express",
};
/** « ×2,5 »: the value of a joker that multiplies (#1311). */
const times = (factor: number) => `×${decimal(factor)}`;
/** « , + 5 »: what « Miroir » adds to the points of the leader; nothing at 0. */
const extra = (bonus: number) => (bonus > 0 ? `, + ${bonus}` : "");
/** The value of a joker on its own: « ×2,5 », « 50 % », « + 5 », « + 5 % ». */
const jokerValue = (joker: ValuedJoker, value: number) =>
  joker === "sabotage" || joker === "false_start"
    ? `${value} %`
    : joker === "home_advantage"
      ? `+ ${value} %`
      : joker === "mirror" || joker === "chrono"
        ? `+ ${value}`
        : times(value);
/** What the card of a joker says of its value, in a few words. */
const jokerCardText = (joker: ValuedJoker, value: number) =>
  ({
    double: "Points",
    all_or_nothing: "Podium parfait : points",
    outsider: "Cote d'un autre athlète",
    cocorico: "Français bien placé",
    sabotage: "Points perdus :",
    mirror: "Points du leader",
    chrono: "Marque trouvée :",
    captain: "Points d'un titulaire",
    personal_best: "Record battu : points",
    false_start: "Points perdus :",
    home_advantage: "À domicile :",
  })[joker] + ` ${jokerValue(joker, value)}`;
/**
 * The case each example counts (`jokerExample`, src/domain/league-jokers.ts, and
 * `managerJokerExample`, src/domain/manager-jokers.ts).
 */
const JOKER_EXAMPLES: Record<ValuedJoker, string> = {
  double: "Un podium parfait",
  all_or_nothing: "Un podium parfait",
  outsider: "« Autre athlète » vainqueur avec une cote de 8",
  cocorico: "Un podium parfait avec un Français",
  sabotage: "Un podium parfait saboté",
  mirror: "Un leader au podium parfait",
  chrono: "Un podium parfait et la marque trouvée",
  captain: `Un titulaire à ${MANAGER_JOKER_EXAMPLE.athlete} points`,
  personal_best: `Un titulaire à ${MANAGER_JOKER_EXAMPLE.athlete} points qui bat son record`,
  false_start: `Un athlète visé à ${MANAGER_JOKER_EXAMPLE.athlete} points`,
  home_advantage: `Une journée à ${MANAGER_JOKER_EXAMPLE.team} points`,
};
/** « 9 janvier », from a day YYYY-MM-DD. */
const dayMonth = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
/** A performance without a mark, in a word. */
const statusWord = (status: string) =>
  ({ dns: "Non-partant", dnf: "Abandon", dq: "Disqualifié·e" })[status] ?? status;
/** What a starter without a mark did, in a sentence (#1036). */
const forfeitWhy = (status: string | null) =>
  ({
    dns: "n'a pas pris le départ (DNS)",
    dnf: "n'a pas terminé (DNF)",
    dq: "a été disqualifié·e (DQ)",
  })[status ?? ""] ?? "n'a pas de marque";
/** A bonus of the Manager on its golden tag: « Or +10 », « PB +5 » (#1036). */
const BONUS_TAGS = {
  first: "Or",
  second: "Argent",
  third: "Bronze",
  personal_best: "PB",
  season_best: "SB",
  national_record: "RN",
  area_record: "RC",
  world_record: "RM",
} as const;
/** How a substitute came in for a place (#1036): « T » tactical, « R » a starter without a mark. */
const SUBSTITUTION_MARK = { tactical: "T", forfeit: "R", bench: "R" } as const;
type SubstitutionKind = keyof typeof SUBSTITUTION_MARK;
/** « 1er janvier », « 29 décembre »: a moment as a day in Paris; `weekday` adds « mardi ». */
const parisDayMonth = (at: Date, weekday = false) =>
  at
    .toLocaleDateString("fr-FR", {
      ...(weekday ? { weekday: "long" } : {}),
      day: "numeric",
      month: "long",
      timeZone: "Europe/Paris",
    })
    .replace(/(\d+) /, (_, day: string) => `${day === "1" ? "1er" : day}\u00a0`);
/** « 18 h 40 », « 18 h »: the hour in Paris. */
const parisHour = (at: Date) => {
  const [hour, minute] = at
    .toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })
    .split(":");
  return `${Number(hour)}\u00a0h${minute === "00" ? "" : `\u00a0${minute}`}`;
};
/** The contact address published on the site: written here only. */
const CONTACT_EMAIL = "frenchtrackprono@gmail.com";
/** Competition levels with a name of their own (#647). */
const LEVEL_NAMES: Record<string, string | undefined> = {
  championnat: "Championnat",
  "diamond-league": "Diamond League",
  "world-indoor-tour-gold": "World Indoor Tour Gold",
};

/** How a mark falls short of a tactical threshold (#1035), before the field and in a sentence. */
const thresholdVerb: Record<ThresholdSense, string> = {
  slower: "court plus lentement que",
  lower: "saute moins haut que",
  shorter_jump: "saute moins loin que",
  shorter_throw: "lance moins loin que",
  fewer: "marque moins de points que",
};
const thresholdBelow: Record<ThresholdSense, string> = {
  slower: "si plus lent que",
  lower: "s'il saute moins haut que",
  shorter_jump: "s'il saute moins loin que",
  shorter_throw: "s'il lance moins loin que",
  fewer: "s'il marque moins de",
};

/** League names for a one-line summary: the first two, then « et N autres ». */
const shortLeagueNames = (names: string[]) => {
  if (names.length <= 2) return names.join(", ");
  const more = names.length - 2;
  return `${names.slice(0, 2).join(", ")} et ${more} ${more === 1 ? "autre" : "autres"}`;
};

/** A discipline inside a sentence: « au saut en longueur », « au 100 m ». */
const inSentence = (name: string) => name.charAt(0).toLocaleLowerCase("fr") + name.slice(1);

export const messages = {
  withSex,
  /** The only way to write points (#706). */
  format: { pts, ptsUnit, gain, points },
  /** Name and place of each competition the app can show (see src/app/competition.ts). */
  competition: {
    /**
     * « 11 sept. 2026 », « 11–13 sept. 2026 », « 30 sept. – 2 oct. 2026 »,
     * « 28 déc. 2026 – 3 janv. 2027 » (#707): the month and the year are written once.
     */
    dates: (from: string, to: string) => {
      const day = (d: string) => String(Number(d.slice(8, 10)));
      const month = (d: string) =>
        new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", {
          month: "short",
          timeZone: "UTC",
        });
      const year = (d: string) => d.slice(0, 4);
      const full = (d: string) => `${day(d)} ${month(d)} ${year(d)}`;
      if (from === to) return full(from);
      if (year(from) !== year(to)) return `${full(from)} – ${full(to)}`;
      if (from.slice(5, 7) !== to.slice(5, 7)) return `${day(from)} ${month(from)} – ${full(to)}`;
      return `${day(from)}–${full(to)}`;
    },
  },
  app: {
    name: "French Track Prono",
    short: "FrenchTrack",
    home: "French Track Prono, accueil",
    skipToContent: "Aller au contenu",
    tagline: "Pronostique les podiums d'athlétisme, chambre tes amis, grimpe au classement.",
    description: "Le jeu de pronostics d'athlétisme de la communauté FrenchTrack.",
  },
  nav: {
    label: "Navigation principale",
    home: "Accueil",
    events: "Compétitions",
    ranking: "Classement",
    league: "Ma ligue",
    leagues: "Ligues",
    manager: "Manager",
  },
  /** Read out while a page loads (#824); the skeleton shows its frame meanwhile. */
  loading: {
    page: "Chargement de la page…",
    manager: "Chargement du Manager…",
    event: "Chargement de l'épreuve…",
    profile: "Chargement du profil…",
    personalBests: "Chargement de tes PB…",
    league: "Chargement de la ligue…",
    leagueEvent: "Chargement de l'épreuve de la ligue…",
    competition: "Chargement de la compétition…",
    athlete: "Chargement de la fiche athlète…",
    myPoints: "Chargement de tes points…",
    managerTeam: "Chargement de l'équipe…",
    managerList: "Chargement de la page Manager…",
  },
  /** The page of a competition, in the game direction (#2103). */
  competitionPage: {
    back: "Compétitions",
    backLabel: "Retour aux compétitions",
    status: { upcoming: "Prochaine compétition", current: "En ce moment", over: "Terminée" },
    /** Over the big countdown: an event still to predict, or the next lock once all are posed. */
    playIn: "À jouer dans",
    nextLock: "Prochaine fermeture dans",
    units: { days: "jours", hours: "heures", minutes: "minutes", seconds: "secondes" },
    /** Read out once before the lock line, in place of the ticking figures. */
    locksSr: "Fermeture des pronos :",
    /** Under the countdown: « Javelot femmes, samedi à 20:30 ». */
    lockLine: (event: string, when: string) => `${event}, ${when}`,
    /**
     * When an event locks, from `now`, Paris time: « ce soir à 20:30 », « aujourd'hui à 14:00 »,
     * « demain à 18:05 », « samedi à 20:30 » within the week, else « samedi 17 juillet à 20:30 ».
     */
    when: (iso: string, now: Date) => {
      const tz = "Europe/Paris";
      const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
      const at = new Date(iso);
      const hour = at.toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: tz,
      });
      const days = Math.round((Date.parse(day(at)) - Date.parse(day(now))) / 86_400_000);
      if (days === 0)
        return Number(hour.slice(0, 2)) >= 18 ? `ce soir à ${hour}` : `aujourd'hui à ${hour}`;
      if (days === 1) return `demain à ${hour}`;
      const weekday = at.toLocaleDateString("fr-FR", { weekday: "long", timeZone: tz });
      if (days > 1 && days < 7) return `${weekday} à ${hour}`;
      const date = at.toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: tz,
      });
      return `${date} à ${hour}`;
    },
    /** A day over a list of events: « samedi 17 juillet ». */
    day: (iso: string) =>
      new Date(iso).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Paris",
      }),
    noProgram: "Programme à venir",
    noProgramHint: "Les épreuves apparaîtront ici dès leur publication.",
    compose: "Composer mon podium",
    myPredictions: "Voir mes pronos",
    play: "Jouer gratuitement",
    pitch: "Devine le 1er, le 2e et le 3e de chaque finale. Sans argent en jeu, un e-mail suffit.",
    seeAll: (count: number) => (count <= 1 ? `Voir l'épreuve` : `Voir les ${count} épreuves`),
    seeRanking: "Voir le classement",
    nextEvents: "Prochaines épreuves",
    lastEvents: "Dernières épreuves",
    championship: "Pour tout le championnat",
    myRank: "Ton classement sur cette compétition",
    rank: (rank: number) => ordinal(rank),
    rankDetail: (total: number, players: number) => `${pts(total)}, sur ${playersCount(players)}`,
    notRanked: "Pas encore classé",
    notRankedHint: "Le classement démarre après la première finale.",
    noPoints: pts(0),
    /** The head of a finished competition: « 284 points », « sur 940 joueurs, 41 épreuves jouées ». */
    overPoints: (total: number) => points(total),
    overDetail: (players: number, played: number) =>
      `sur ${playersCount(players)}, ${played} ${played <= 1 ? "épreuve jouée" : "épreuves jouées"}`,
  },
  /** « Le saviez-vous ? » (#766), right under the next action on the player's home (#932). */
  funFacts: {
    heading: "Le saviez-vous ?",
    tag: {
      predictions: "Pour tes pronos",
      oddity: "Insolite",
      bar: "Pour briller au bar",
    },
    another: "Un autre",
    close: "Fermer jusqu'à demain",
    /**
     * The facts about the game, written from the points the real scale gives (decision B): they
     * follow the admin's scale, no figure is typed here.
     */
    game: (f: {
      exactSlot: number;
      wrongPlace: number;
      perfectPodium: number;
      markExact: number;
      /** A perfect podium with the joker; null when the joker is not in play. */
      double: number | null;
      allOrNothing: number | null;
    }) => {
      const jokers = [
        f.double ? `${points(f.double)} avec le ${LEAGUE_JOKER_NAMES.double}` : null,
        f.allOrNothing
          ? `${points(f.allOrNothing)} avec le ${LEAGUE_JOKER_NAMES.all_or_nothing}`
          : null,
      ].filter(Boolean);
      const bonus = f.perfectPodium > 3 * f.exactSlot;
      return [
        f.perfectPodium > 0 && {
          id: "game-perfect-podium",
          title: "Le podium parfait",
          body: `Les trois athlètes à la bonne place : ${points(f.perfectPodium)} pour une seule épreuve${bonus ? ", bonus du podium parfait compris" : ""}.`,
        },
        jokers.length > 0 && {
          id: "game-league-jokers",
          title: "Les jokers de ligue",
          body: `Dans une ligue, chaque joker ne se joue qu'une fois : un podium parfait rapporte ${jokers.join(", ")}.`,
        },
        f.exactSlot > 0 &&
          f.wrongPlace > 0 && {
            id: "game-wrong-place",
            title: "Sur le podium, mais pas à sa place",
            body: `Un athlète bien placé rapporte ${points(f.exactSlot)} ; sur le podium à une autre place, il rapporte quand même ${points(f.wrongPlace)}.`,
          },
        f.markExact > 0 && {
          id: "game-mark",
          title: "La perf juste",
          body: `Pronostiquer la perf de tes athlètes est facultatif, mais si l'athlète finit sur le podium, une perf dans la tolérance de la discipline rapporte ${points(f.markExact)} de plus.`,
        },
      ].filter((fact) => fact !== false);
    },
  },
  /** The yellow and red cards of a player (#2387, boards/2380). */
  sanctions: {
    reasonLabel: "Motif donné par l'équipe",
    contact: "Écrire à l'équipe",
    contactHref: `mailto:${CONTACT_EMAIL}`,
    yellowTitle: "Carton jaune",
    yellowIntro: "L'équipe te donne un avertissement.",
    yellowText:
      "Rien ne change pour tes pronos, tes points et tes ligues. La prochaine fois, ton compte peut être suspendu.",
    understood: "J'ai compris",
    /** The team replaced the pseudo (#2388): « En attendant, tu t'appelles Joueur_4821. » */
    meanwhile: "En attendant, tu t'appelles",
    choosePseudo: "Choisir un autre pseudo",
    closing: "En cours…",
    unfair: "Ce n'est pas juste ? Écris-nous",
    suspendedFor: (days: number) => `Suspendu ${days}\u00a0${days <= 1 ? "jour" : "jours"}`,
    suspendedForGood: "Compte suspendu",
    /** « Jusqu'au mardi 29 décembre à 18 h 40 », Paris time. */
    until: (end: Date) => `Jusqu'au ${parisDayMonth(end, true)} à\u00a0${parisHour(end)}`,
    noEnd: "Sans date de fin",
    day: (day: number, days: number) => `Jour ${day} sur ${days}`,
    backIn: (daysLeft: number) =>
      daysLeft <= 1 ? "Retour dans moins de 24\u00a0h" : `Retour dans ${daysLeft}\u00a0jours`,
    effects: {
      forDays: {
        stops:
          "Pas de nouveau prono, de joker, d'enchère ni de réaction, et pas de nouvelle ligue.",
        stays: [
          "Tes points et ta place restent. Les podiums déjà posés comptent.",
          "Tu peux suivre les finales et tes ligues.",
        ],
      },
      forGood: {
        stops: "Tu ne peux plus jouer et tu sors des classements en cours.",
        stays: ["Tes points restent dans les saisons terminées."],
      },
    },
    mistake: "Tu penses que c'est une erreur ? Écris-nous, quelqu'un de l'équipe relit ton cas.",
    deleteAccount: "Supprimer mon compte",
    /** The banner of a final, a league or a mercato; `end` null: for good. */
    short: (end: Date | null) =>
      end ? `Suspendu jusqu'au ${parisDayMonth(end)}` : "Compte suspendu",
    why: "Voir pourquoi",
    predictionClosed: "Pronos fermés pour toi",
    watchOnly: "Tu peux regarder l'épreuve, pas poser de podium.",
    podiumKept: "Ton podium reste posé. Tu ne peux pas le changer pendant ta suspension.",
    backTitle: "Te revoilà en piste",
    backText: "Ta suspension est terminée. Tu peux de nouveau tout jouer.",
    closeBack: "Fermer ce message",
  },
  clubNotices: {
    validated: (club: string) =>
      `Ton club « ${club} » est validé : les autres joueurs le voient sur ta fiche.`,
    renamed: (club: string, name: string) =>
      `Ton club « ${club} » s'appelle maintenant « ${name} ».`,
    removed: (club: string) =>
      `Le club « ${club} » a été retiré de la liste. Choisis ton club dans ton profil.`,
    merged: (club: string, name: string) =>
      `Ton club « ${club} » existait déjà : tu es maintenant au club « ${name} ».`,
    pseudoRenamed: (pseudo: string) =>
      `Ton pseudo ne respectait pas les règles : tu t'appelles maintenant « ${pseudo} ». Tu peux le changer dans ton profil.`,
    managerLeagueDeleted: (league: string) =>
      `La ligue Manager « ${league} » a été supprimée par son créateur avant le mercato.`,
    dismiss: "OK",
    dismissing: "En cours…",
  },
  playerHome: {
    /** « Bienvenue » until a first prediction, then « Salut » (#526). */
    hello: (pseudo: string, isNew: boolean) => (isNew ? `Bienvenue, ${pseudo}` : `Salut ${pseudo}`),
    /** « À jouer » of the home (#1495), under the evening card. */
    evening: {
      others: (n: number) => `${n} ${n <= 1 ? "autre finale" : "autres finales"} dans Mes pronos`,
    },
    /** « Manager » of the home (#1988): one line per league where something waits. */
    /** The card of the championship games (#2345), under the name of the championship. */
    championship: {
      toDo: { nationalTeam: "Fais ta sélection", pentathlon: "Remplis ton pentathlon" },
      names: { nationalTeam: "Ma sélection", pentathlon: "Le pentathlon" },
      done: {
        nationalTeam: (done: number, size: number) => `${athletesCount(done)} sur ${size}`,
        pentathlon: (done: number, size: number) =>
          `${done} ${done <= 1 ? "réponse" : "réponses"} sur ${size}`,
      },
      timeLeft: ({ days, hours, minutes }: { days: number; hours: number; minutes: number }) => {
        if (days > 0) return `${days} ${days === 1 ? "jour" : "jours"}`;
        if (hours > 0) return `${hours} h`;
        return `${Math.max(1, minutes)} min`;
      },
      beforeLock: "avant le verrou",
      going: (going: number, picked: number) => {
        if (going === 0)
          return picked === 1 ? "Ton athlète ne part pas" : `Aucun de tes ${picked} ne part`;
        return `${going} de tes ${picked} ${going === 1 ? "part" : "partent"}`;
      },
      announced: (points: number) => `${points} ${points <= 1 ? "point" : "points"} à l'annonce`,
      place: (rank: number) => ordinal(rank),
      outOf: (players: number) => `sur ${players.toLocaleString("fr-FR")}`,
      standing: (rank: number, players: number) =>
        `${ordinal(rank)} sur ${players.toLocaleString("fr-FR")} ${players <= 1 ? "joueur" : "joueurs"}`,
      points: (points: number) => points.toLocaleString("fr-FR"),
      unit: (points: number) => (points <= 1 ? "pt" : "pts"),
    },
    manager: {
      title: "Manager",
      seeAll: (count: number) => `Tout voir (${count})`,
      line: (league: string, opponent: string | null) =>
        opponent ? `${league}, contre ${opponent}` : league,
      /** The open Manager express evening (#2042): the line reads its own settings. */
      express: {
        cue: "Soirée Manager express",
        cueComposed: "Ton équipe express est prête",
        line: (athletes: number, budget: number) =>
          `Choisis ${athletesCount(athletes)} pour ${budget} crédits`,
        lineComposed: "Tu peux la changer jusqu'au verrou",
        locks: (duration: string) => `Verrouille dans ${duration}`,
      },
    },
    action: {
      label: "Ta prochaine action",
      yourTurn: "À toi de jouer",
      firstPrediction: "Ton premier prono",
      locksIn: (duration: string) => `Verrouille dans ${duration}`,
      startsAt: (day: string, time: string) =>
        `Départ ${day} à ${time} (heure de Paris). Choisis ton 1er, ton 2e et ton 3e avant le verrou.`,
      play: "Faire mon podium",
      sameDay: (count: number, when: string) =>
        `${count === 1 ? "1 autre finale" : `${count} autres finales`} ${when}`,
      sameDayWhen: {
        evening: "ce soir",
        today: "aujourd'hui",
        tomorrow: "demain",
        later: (day: string) => day,
      },
      nextCompetition: "Prochaine compétition",
      finals: (count: number) => (count <= 1 ? `${count} finale` : `${count} finales`),
      programme: "Voir le programme",
      /** Only finals waiting for their rounds are left (#3145). */
      waiting: "Bientôt à pronostiquer",
      waitingStart: (day: string, time: string) => `Départ ${day} à ${time} (heure de Paris).`,
    },
    league: {
      emptyTitle: "C'est entre amis que ça se joue",
      emptyText:
        "Crée ta ligue, partage le code, et regarde le classement bouger après chaque finale.",
      create: "Créer ma ligue",
      joinPublic: "Ou rejoindre une ligue publique",
    },
    /** « Toi et tes potes » (#1451): my place in one of my leagues and what moved last evening. */
    friends: {
      title: "Toi et tes potes",
      pick: "Ligue affichée",
      /** « 7e », the number large and its suffix small. */
      rankSuffix: (rank: number) => (rank === 1 ? "er" : "e"),
      of: (players: number, total: number) => `sur ${players}, ${pts(total)}`,
      news: {
        passed: (
          pseudo: string,
          others: number,
          gap: number,
          when: "tonight" | "yesterday" | "earlier",
        ) => {
          const who =
            others === 0
              ? `${pseudo} t'a doublé`
              : `${pseudo} et ${others === 1 ? "1 autre" : `${others} autres`} t'ont doublé`;
          const left =
            gap > 0
              ? `Il te reste ${pts(gap)} à reprendre.`
              : "Tu es à égalité de points avec le joueur devant toi.";
          return `${who} ${EVENING[when]}. ${left}`;
        },
        gained: (places: number, when: "tonight" | "yesterday" | "earlier") =>
          `Tu as gagné ${places} ${places === 1 ? "place" : "places"} ${EVENING[when]}.`,
        held: (when: "tonight" | "yesterday" | "earlier") =>
          `Tu as tenu ta place ${EVENING[when]}.`,
        alone: "Tu es seul dans cette ligue pour l'instant : invite tes potes avec le code.",
      },
      me: "Toi",
      ranking: "Voir le classement",
      /** « Battez FrenchTrack sur 100 m haies H : 6 points contre 4, gagné ». */
      challenge: {
        name: "Battez FrenchTrack",
        rest: (event: string, detail: string) => `sur ${event} : ${detail}`,
        score: (mine: number, frenchTrack: number) => `${points(mine)} contre ${frenchTrack}`,
        verdict: {
          won: "gagné",
          lost: "perdu",
          tie: "égalité",
          no_prediction: "pas de prono",
        },
        open: "à toi de jouer",
        waiting: "verdict au résultat",
      },
      unavailable: "Le classement de ta ligue ne se charge pas pour l'instant.",
    },
    lastResult: {
      /** « 2 athlètes bien placées », in the gender of the event. */
      detail: (exact: number, onPodium: number, gender: "F" | "M" | "X") => {
        const e = gender === "F" ? "e" : "";
        const athletes = (n: number) => `${n} athlète${n > 1 ? "s" : ""}`;
        if (exact > 0) return `${athletes(exact)} bien placé${e}${exact > 1 ? "s" : ""}`;
        if (onPodium > 0) return `${athletes(onPodium)} sur le podium`;
        return gender === "F" ? "Aucune athlète sur le podium" : "Aucun athlète sur le podium";
      },
    },
    /** The card asking an incomplete profile to be completed (#540). */
    completeProfile: {
      firstPodium: "Ton premier podium est posé !",
      title: "Complète ton profil",
      open: "Compléter",
      later: "Plus tard",
      laterLabel: "Plus tard : masquer pendant 30 jours",
      /** « Étape 1 sur 2 » above the title of each step (#889). */
      step: (n: number) => `Étape ${n} sur 2`,
      clubTitle: "Mon club",
      clubText: "Ton club s'affiche sous ton athlète, avec ton pseudo.",
      next: "Suivant",
      /** Under the club search: what the other players see (#1608). */
      visible:
        "Visible par les autres joueurs : pseudo, dossard et club. Un nouveau club est vérifié avant d'apparaître.",
      familiesTitle: "Mes épreuves",
      familiesText:
        "Choisis ta bande : touche un animal pour l'allumer, plusieurs si tu veux. Tes épreuves restent visibles par toi seul.",
      back: "Retour",
      done: "C'est enregistré : ton profil est complet.",
      family: {
        sprint: "Sprint",
        hurdles: "Haies",
        middle_distance: "Demi-fond",
        jumps: "Sauts",
        throws: "Lancers",
        combined: "Épreuves combinées",
      },
      precise: "Préciser les épreuves",
      save: "Enregistrer",
      saving: "Enregistrement…",
    },
  },
  /** The « Dans ma communauté » block of the home and its page (#673). */
  community: {
    title: "Dans ma communauté",
    seeAll: "Tout voir",
    /** The one card of the home (#1451). */
    homeTitle: "Ma communauté",
    seeAllCount: (n: number) => `Tout voir (${n})`,
    /** The lines of the home card (#1846): the kind, then the sentence. */
    news: {
      poll: "Sondage",
      episode: "Podcast",
      announcement: "FrenchTrack",
      leagues: "Dans tes ligues",
      leaguesText: (n: number) => (n <= 1 ? "1 nouveauté" : `${n} nouveautés`),
    },
    pageTitle: "Ma communauté",
    pageSubtitle: "Les grands moments du jeu, tes ligues et les nouvelles de FrenchTrack.",
    back: "Retour à l'accueil",
    empty:
      "Rien de neuf pour l'instant. Les nouveautés de tes ligues, les annonces FrenchTrack et les sondages arriveront ici.",
    /** The page « Ma communauté » (#1989): polls, one line per league with news, FrenchTrack. */
    feed: {
      back: "Retour",
      title: "Ma communauté",
      leaguesTitle: "Dans tes ligues",
      frenchtrackTitle: "De FrenchTrack",
      /** « Les Pointes : 3 nouveautés »: the moments of the last 24 hours of a league. */
      leagueCount: (n: number) => (n <= 1 ? "1 nouveauté" : `${n} nouveautés`),
      seeLeagues: "Voir mes ligues",
      empty: "Rien ici pour l'instant. Les annonces FrenchTrack et les sondages arriveront ici.",
      emptyAction: "Voir les compétitions",
      episode: "Nouvel épisode du podcast",
      ago: (iso: string, now: Date) => {
        const days = Math.floor((now.getTime() - Date.parse(iso)) / 86_400_000);
        return days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : `il y a ${days} jours`;
      },
      day: (iso: string) =>
        new Date(iso).toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Europe/Paris",
        }),
    },
    /** « Dans tout le jeu » (#1992): the big moments of the whole game, for every player. */
    game: {
      title: "Dans tout le jeu",
      /** The step of the podium of the season: « 1er », « 2e », « 3e ». */
      place: (rank: number) => ordinal(rank),
      /** Under the title: the last evening with a moment, and its competition. */
      when: (day: string, today: string, competition: string) => {
        if (day === today) return `Ce soir, ${competition}`;
        const label = new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Europe/Paris",
        });
        return `${label.charAt(0).toUpperCase()}${label.slice(1)}, ${competition}`;
      },
      /** The end of the season, written after the day: « Mercredi 30 septembre, fin de la saison ». */
      seasonEnd: "fin de la saison",
      points: (n: number) => `${n.toLocaleString("fr-FR")} pts`,
      me: "Toi",
      newLeader: "Nouveau n° 1",
      youLeader: "Tu es n° 1",
      newClub: "Nouveau club n° 1",
      yourClub: "Ton club est n° 1",
      /** « N° 1 chez les guépards ». */
      newFamily: (plural: string) => `N° 1 chez les ${plural}`,
      rare: "Podium rare",
      rareLabel: "Podium parfait rare",
      justAhead: (who: string, points: string) => `Juste devant ${who}, ${points}.`,
      /** « 12 joueurs sur 940 ont trouvé le podium du 1500 m h ». */
      rareFound: (finders: number, predictions: number, event: string) =>
        `${finders.toLocaleString("fr-FR")} ${finders <= 1 ? "joueur" : "joueurs"} sur ${predictions.toLocaleString("fr-FR")} ${finders <= 1 ? "a" : "ont"} trouvé le podium du ${event}`,
      youFound: "Tu en fais partie",
      clubAverage: "Moyenne par joueur",
      leaderLine: (pseudo: string) => `${pseudo} devient n° 1 du général`,
      clubLine: (club: string) => `${club} devient le club n° 1`,
      /** « Podium 2025-26 »: the season already written by seasonName. */
      seasonPodium: (season: string) => `Podium ${season}`,
      /** A line: « Podium 2025-26 : Agile Puma 1er ». */
      seasonPodiumLine: (season: string, pseudo: string) => `Podium ${season} : ${pseudo} 1er`,
      youOnPodium: "Tu es sur le podium",
      seasonClub: "Club de la saison",
      yourSeasonClub: "Ton club est le club de la saison",
      seasonClubLine: (club: string) => `${club} est le club de la saison`,
      familiesChange: (n: number) =>
        n <= 1 ? "1 famille change de premier" : `${n} familles changent de premier`,
      seeMore: "Voir plus",
    },
    announcement: {
      label: {
        episode: "Nouvel épisode",
        competition_open: "Compétition ouverte",
        schedule: "Programme publié",
        scale: "Barème",
        joker: "Joker",
      },
      listen: "Écouter l'épisode",
      see: "Voir",
    },
    /** The « Battez FrenchTrack » moment (#877); its sentences are those of `challenge`. */
    poll: {
      label: "Sondage",
      choose: "Choisis ta réponse : les résultats s'affichent après ton vote.",
      voting: "Vote en cours…",
      voted: "Merci, ton vote est compté.",
      myVote: "Ton vote",
      closed: "Sondage clos",
      /** « Clôture samedi 21 novembre à 20:00 », Paris time. */
      closesAt: (iso: string) => {
        const date = new Date(iso);
        const day = date.toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Europe/Paris",
        });
        const time = date.toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Paris",
        });
        return `Clôture ${day} à ${time}`;
      },
      votes: (n: number) => (n <= 1 ? `${n} vote` : `${n} votes`),
      percent: (n: number) => `${n} %`,
      /** Screen readers: « Bravo : 60 %, ton vote ». */
      result: (option: string, percent: number, mine: boolean) =>
        `${option} : ${percent} %${mine ? ", ton vote" : ""}`,
    },
  },
  visitorHome: {
    title: "Devine le podium. Bats tes amis.",
    intro: "Essaie tout de suite : touche celles que tu vois finir 1re, 2e et 3e de ce 100 m.",
    play: "Faire mon premier prono",
    free: "Gratuit, sans argent en jeu. Un e-mail suffit pour jouer.",
    stepsTitle: "Et pour de vrai ?",
    nextTitle: "Prochaine compétition",
    days: (n: number) => (n <= 1 ? "jour" : "jours"),
    today: "En cours",
    venue: { indoor: "en salle", outdoor: "plein air" },
    seeEvents: "Voir les épreuves",
    friendsTitle: "Encore mieux entre amis",
    friends:
      "Crée une ligue, partage le code, et regarde le classement bouger après chaque finale.",
    createLeague: "Créer une ligue",
  },
  /**
   * The trial race of the visitor's home (#2101): a women's 100 m of five made-up athletes (a first
   * name and a country, never a real one), played on the phone only.
   */
  trialRace: {
    label: "Course d'essai : 100 m femmes",
    athletes: [
      { name: "Nora", country: "JAM", countryName: "Jamaïque" },
      { name: "Zoé", country: "FRA", countryName: "France" },
      { name: "Kim", country: "USA", countryName: "États-Unis" },
      { name: "Awa", country: "CIV", countryName: "Côte d'Ivoire" },
      { name: "Lena", country: "POL", countryName: "Pologne" },
    ],
    place: (slot: number) => (slot === 1 ? "1re" : `${slot}e`),
    ask: (slot: number) => `Qui finit ${slot === 1 ? "1re" : `${slot}e`} ?`,
    ready: "À vos marques",
    running: "C'est parti",
    start: "Donner le départ",
    again: "Refaire la course",
    /** What a lane says to a screen reader. */
    lane: {
      pick: (name: string, country: string, slot: number) =>
        `${name}, ${country}, choisir ${slot === 1 ? "1re" : `${slot}e`}`,
      picked: (name: string, country: string, slot: number) =>
        `${name}, ${country}, choisie ${slot === 1 ? "1re" : `${slot}e`}, retirer`,
      full: (name: string, country: string) => `${name}, ${country}, podium complet`,
      finished: (name: string, rank: number, outcome: string) =>
        `${name}, ${rank === 1 ? "1re" : `${rank}e`}${outcome ? `, ${outcome}` : ""}`,
    },
    outcome: {
      exact: (n: number) => `${gain(n)}, à la bonne place`,
      on_podium: (n: number) => `${gain(n)}, sur le podium`,
      off_podium: "pas sur le podium",
    },
    verdict: {
      perfect: "Podium parfait",
      great: "Joli coup",
      good: "Bien vu",
      close: "Presque",
    },
    /** The explanation under the points: what counted, then what the perfect podium is worth. */
    detail: (exact: number, onPodium: number, perfectPoints: number) => {
      const parts: string[] = [];
      if (exact > 0) parts.push(`${athletesCount(exact)} à la bonne place`);
      if (onPodium > 0) parts.push(`${onPodium} sur le podium mais pas à la bonne place`);
      const counted = parts.length > 0 ? `${parts.join(", ")}. ` : "";
      return exact === 3
        ? `${counted}Il n'y a pas mieux.`
        : perfectPoints > 0
          ? `${counted}Le podium parfait vaut ${points(perfectPoints)}.`
          : counted.trim();
    },
    /** Read out once the race is over. */
    result: (total: number, verdict: string, detail: string) =>
      `${pts(total)}, ${verdict}. ${detail}`,
  },
  /** The Leagues and Manager tabs for a visitor (#934, #2101): what it is, an example, « Jouer gratuitement ». */
  visitorTeaser: {
    demo: "Exemple",
    play: "Jouer gratuitement",
    leagues: {
      text: "Crée une ligue entre amis, partage son code et suivez votre classement après chaque finale.",
      demoTitle: "Les copains du stade",
      /** Made-up players, named after the animals of the band. */
      demoRows: [
        { pseudo: "Agile Puma", animal: "chat", points: 42 },
        { pseudo: "Toi", animal: "renard", points: 37, me: true },
        { pseudo: "Petit Ours", animal: "ours", points: 30 },
      ],
      demoLead: "Agile Puma a 5 points d'avance sur toi.",
      demoLeft: "Il reste 3 finales ce soir.",
    },
    manager: {
      text: "Recrute tes athlètes, aligne ton équipe et affronte un autre manager de ta ligue à chaque journée.",
      teamTitle: "Ton équipe",
      /** Made-up athletes, in the order of the stadium places (sprint, distance, field). */
      demoAthletes: [
        {
          name: "Nora Vale",
          discipline: "100 m",
          family: "sprint",
          country: "JAM",
          points: 118,
          won: true,
        },
        {
          name: "Kofi Badu",
          discipline: "200 m",
          family: "sprint",
          country: "GHA",
          points: 112,
          won: false,
        },
        {
          name: "Abel Tessa",
          discipline: "5000 m",
          family: "long",
          country: "ETH",
          points: 115,
          won: true,
        },
        {
          name: "Faith Koros",
          discipline: "1500 m",
          family: "middle",
          country: "KEN",
          points: 117,
          won: true,
        },
        {
          name: "Lena Krol",
          discipline: "Hauteur",
          family: "vertical_jumps",
          country: "POL",
          points: 121,
          won: true,
        },
        {
          name: "Axel Lind",
          discipline: "Perche",
          family: "vertical_jumps",
          country: "SWE",
          points: 109,
          won: true,
        },
      ],
      demoResult: "Victoire contre Grand Lièvre",
      demoRound: "Journée 7, 3 points au classement",
      demoScore: "692 à 679",
    },
  },
  /** The three steps, on the visitor's home and on the player's until a first prediction. */
  howItWorks: {
    title: "Comment ça marche",
    steps: (exact: number, perfect: number) => [
      {
        title: "Choisis une finale",
        text: "De vrais athlètes, de vraies compétitions. Chaque épreuve affiche le temps qu'il te reste.",
      },
      {
        title: "Compose ton podium",
        text: "Trois taps : 1er, 2e, 3e. Tu peux changer d'avis jusqu'au départ.",
      },
      {
        title: "Marque des points",
        text:
          exact > 0
            ? `${points(exact)} par athlète à la bonne place, ${perfect} pour le podium parfait.`
            : perfect > 0
              ? `${points(perfect)} pour le podium parfait.`
              : "Compare ton podium au podium officiel.",
      },
    ],
    dismiss: "Masquer « Comment ça marche »",
  },
  start: {
    none: "Aucune compétition à venir pour l'instant.",
    inDays: (days: number) => (days === 0 ? "En cours" : days === 1 ? "Demain" : `Dans ${days} j`),
    events: eventsCount,
    /** The finals of a competition, or « programme à venir » before any (never « 0 épreuve »). */
    program: (finals: number) => (finals > 0 ? eventsCount(finals) : "programme à venir"),
  },
  /** The sheet of a discipline for a beginner (#1352), over the event card or page. */
  disciplineSheet: {
    open: "C'est quoi ?",
    openLabel: (event: string) => `C'est quoi ? ${event}`,
    loading: "Chargement de la fiche…",
    error: "La fiche n'a pas pu être chargée.",
    retry: "Réessayer",
    empty: "Pas encore de fiche pour cette discipline.",
    records: "Les records",
    record: { world: "Record du monde", france: "Record de France" },
    holder: (holder: string, year: number) => `${holder}, ${year}`,
    updatedOn: (day: string) =>
      `Mis à jour le ${new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })}`,
    tip: "Mon conseil de prono",
    favourites: (gender: "F" | "M" | "X") =>
      gender === "F" ? "Les favorites de cette finale" : "Les favoris de cette finale",
    odds: (odds: number) => `cote ${odds.toLocaleString("fr-FR")}`,
    drawing: (event: string) => `Schéma : ${event}`,
    /** The labels of the drawings, validated on 22 Dec 2026. Numbers with a French comma. */
    diagram: {
      start: "départ",
      blocks: "départ, les blocs",
      finish: "arrivée",
      startAndFinish: "départ et arrivée",
      straight: (metres: number) => `${metres} m en ligne droite`,
      lanes: "8 couloirs, aucun virage",
      hurdles: (count: number, heightCm: number) =>
        `${count} haies de ${heightCm.toLocaleString("fr-FR")} cm`,
      hurdleGaps: (first: number, between: number, last: number) =>
        `1re haie à ${first.toLocaleString("fr-FR")} m, puis ${between.toLocaleString("fr-FR")} m entre deux haies, ${last.toLocaleString("fr-FR")} m de la dernière à l'arrivée`,
      bend: (metres: number) =>
        metres === 300 ? "deux virages, puis la ligne droite" : "un virage, puis la ligne droite",
      staggered: "départs décalés selon le couloir",
      oneLap: "1 tour, chacun dans son couloir",
      lastHundred: "les 100 derniers mètres font mal",
      lapHurdles: (heightCm: number) => `10 haies de ${heightCm.toLocaleString("fr-FR")} cm`,
      lapHurdleGaps: "1re haie à 45 m, puis 35 m entre deux haies, 40 m de la dernière à l'arrivée",
      laps: (metres: number, quarters: number) => {
        if (metres === 1609) return "un peu plus de 4 tours";
        const whole = Math.floor(quarters / 4);
        const rest = ["", " et quart", " et demi", " et trois quarts"][quarters % 4];
        return `${whole} tours${rest}`;
      },
      lastLap: "le dernier tour décide souvent",
      steeple: "28 barrières, 7 rivières",
      steepleNote: "les barrières ne tombent pas",
      water: "la rivière",
      relayShort: "3 passages de témoin",
      relayShortNote: "dans des zones de 30 m",
      relayLong: "1 tour chacun",
      relayLongNote: "4 relayeurs, 3 passages",
      relayZone: "zone de passage, 20 m",
      runUp: "élan",
      board: "planche",
      sand: "sable",
      measured: "longueur mesurée",
      attempts: "3 à 6 essais, le meilleur compte",
      hop: "cloche-pied",
      step: "foulée",
      jump: "saut",
      tripleBoard: (metres: number) => `planche à ${metres} m du sable`,
      curve: "course en courbe",
      bar: "barre",
      barNote: "la barre peut trembler, pas tomber",
      mat: "tapis",
      heights: "3 essais par hauteur",
      poleRunUp: "élan, environ 40 m",
      box: "butoir",
      pole: "perche",
      circle: (metres: number) => `cercle de ${metres.toLocaleString("fr-FR")} m`,
      sector: "secteur de 35 degrés",
      cage: "cage",
      javelinRunUp: "piste d'élan, pas de cercle",
      line: "ligne",
      javelinNote: "la pointe doit toucher le sol en premier",
      half: "21,1 km, la moitié",
      wall: "30 km, là où ça craque",
      marathonFinish: "arrivée, 42,195 km",
      road: "42,195 km sur route, en ville",
      combined: (count: number) => `${count} épreuves, un total de points`,
    },
  },
  events: {
    filtersLabel: "Filtrer les épreuves",
    filters: { todo: "À faire", posed: "Posés", done: "Terminées", all: "Toutes" },
    /** The first filter of a competition outside the player's leagues (#1842): free predictions. */
    openFilter: "Ouvertes",
    gender: GENDER,
    /** « 100 m femmes », « Relais mixte 4x100 m » (never the gender twice). */
    name: (discipline: string, gender: keyof typeof GENDER) =>
      eventLabel(discipline, GENDER[gender]),
    status: { upcoming: "À venir", live: "En cours", finished: "Terminé" },
    featured: "Phare",
    posed: "Posé",
    /** A podium an athlete left (#3050). */
    toComplete: "À compléter",
    /** The button of an event still to predict (#1614). */
    play: "Jouer",
    /** « Ferme dans 48 min »: the time left before the lock, on a card to play (#1614). */
    closesIn: (duration: string) => `Ferme dans ${duration}`,
    /** The line of a finished event: « Vainqueur : Kofi A. » (#1614). */
    winnerLine: (name: string) => `Vainqueur : ${name}`,
    /** « Modifiable jusqu'à 20:40 » under a podium posed (#1614). */
    editableUntil: (hour: string) => `Modifiable jusqu'à ${hour}`,
    locksIn: (duration: string) => `Verrouille dans ${duration}`,
    locksOn: (day: string, hour: string) => `Verrouille le ${day} à ${hour}`,
    editable: "modifiable",
    /** My podium on the card of an open event (#800): « Léa F., Ana B., autre ». */
    myPodium: (names: string[]) => names.join(", "),
    otherAthlete: "autre",
    /** The winner on the card of a finished event (#800). */
    winner: (name: string) => name,
    perfect: "Podium parfait !",
    notPlayed: "Pas joué",
    /** « 100 m femmes, 20:35 ». */
    cardLabel: (name: string, hour: string) => `${name}, ${hour}`,
    empty: "Aucune épreuve pour ce filtre.",
    allPosed: "Tout est posé pour l'instant.",
    loading: "Chargement des épreuves…",
  },
  /** The « Compétitions » tab (#659): one competition, its days, its events by session. */
  competitions: {
    label: "Compétition",
    change: "Changer",
    changeLabel: (name: string) => `Changer de compétition (${name} affichée)`,
    sheet: {
      title: "Choisir une compétition",
      close: "Fermer",
      search: "Rechercher une compétition ou une ville",
      scopeLabel: "Type de compétition",
      scope: { all: "Toutes", international: "Internationales", france: "France" },
      mine: "Dans mes ligues",
      past: "Terminées",
      none: "Aucune compétition ne correspond.",
      france: "France",
      shown: "affichée",
      /** The season sheet and the « Voir plus » of « Terminées » (#2046). */
      seasonTitle: "Saison",
      seasonIntro: "Les compétitions terminées sont rangées par saison.",
      back: "Retour",
      more: (n: number) => `Voir plus (${n})`,
      results: (n: number) => `${n} ${n === 1 ? "résultat" : "résultats"}, toutes saisons`,
      resultState: (state: "coming" | "live" | "over", season: string) =>
        `${{ coming: "À venir", live: "En cours", over: "Terminée" }[state]}, saison ${season}`,
    },
    month: (month: string) =>
      new Date(`${month}-15T12:00:00Z`).toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    days: {
      label: "Jours de la compétition",
      today: "auj.",
      todayLabel: "aujourd'hui",
      doneLabel: "terminé",
      /** The word under a finished day (#1614). */
      done: "fini",
    },
    sessions: { morning: "Matin", afternoon: "Après-midi", evening: "Soir" },
    /** The first line under the name of the competition: « Lisbonne, du 12 au 14 déc., 38 épreuves » (#1614). */
    detailsLine: (city: string | null, from: string, to: string, finals: number) => {
      const day = (d: string) => String(Number(d.slice(8, 10)));
      const month = (d: string) =>
        new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", {
          month: "short",
          timeZone: "UTC",
        });
      const range =
        from === to
          ? `le ${day(from)} ${month(from)}`
          : from.slice(5, 7) === to.slice(5, 7)
            ? `du ${day(from)} au ${day(to)} ${month(to)}`
            : `du ${day(from)} ${month(from)} au ${day(to)} ${month(to)}`;
      return [city, range, finals > 0 ? eventsCount(finals) : "programme à venir"]
        .filter(Boolean)
        .join(", ");
    },
    progress: {
      label: "Ma progression",
      /** The caption of each tile (#1614). */
      todoCaption: "à pronostiquer",
      /** Outside the player's leagues (#1842): nothing to do, finals open for the general. */
      openCaption: "finales ouvertes",
      /** In one of the player's leagues (#1842). */
      leaguesCaption: "à faire pour tes ligues",
      posedCaption: "podiums posés",
      pointsCaption: "gagnés",
      todo: (n: number) => `${n} à pronostiquer`,
      todoLabel: (n: number) => `${eventsCount(n)} à pronostiquer ce jour`,
      openLabel: (n: number) => `${eventsCount(n)} ouverte${n <= 1 ? "" : "s"} ce jour`,
      leaguesLabel: (n: number) => `${eventsCount(n)} à faire pour tes ligues ce jour`,
      posed: (posed: number, total: number) => `${posed}/${total} posés`,
      posedLabel: (posed: number, total: number) =>
        `${posed} ${posed <= 1 ? "podium posé" : "podiums posés"} sur ${total} dans la compétition`,
      points: pts,
      pointsLabel: (n: number) => `${points(n)} gagnés`,
    },
    emptyDay: "Aucune épreuve ce jour-là.",
    /** Under the tiles (#1842): a competition outside the player's leagues, then inside one. */
    free: {
      text: "Pronos libres : ils comptent au classement général. Dans une ligue, ils comptent aussi face à tes potes.",
      create: "Créer ma ligue",
    },
    countsIn: (names: string[]) => `Compte dans ${shortLeagueNames(names)}.`,
    pending: {
      title: "Le programme n'est pas encore publié",
      text: "Les épreuves arrivent dès que l'organisateur publie l'horaire.",
      startsIn: (days: number) =>
        days === 0
          ? "Ça commence aujourd'hui"
          : days === 1
            ? "Début demain"
            : `Début dans ${days} jours`,
      notify: "Me prévenir à la publication",
      notified: "Tu seras prévenu",
      saving: "Enregistrement en cours…",
      notifiedHint: "Touche à nouveau pour ne plus être prévenu.",
      signIn: "Connecte-toi pour être prévenu",
      deviceHint:
        "La notification arrive sur les appareils où tu as activé les notifications (profil).",
      error: "Impossible d'enregistrer pour le moment. Réessaie dans un instant.",
      seeLive: "Voir une compétition en cours",
    },
  },
  leaderboard: {
    change: (n: number) =>
      n > 0
        ? `gagne ${n} ${n === 1 ? "place" : "places"}`
        : n < 0
          ? `perd ${-n} ${n === -1 ? "place" : "places"}`
          : "garde sa place",
    label: "Classement",
    podium: "Podium",
    podiumPlace: (rank: number, pseudo: string, total: number) =>
      `${ordinal(rank)} : ${pseudo}, ${points(total)}`,
    me: "Toi",
    tie: "ex æquo",
    position: (rank: number) => ordinal(rank),
    points,
    perfect: (n: number) => (n === 1 ? "1 podium parfait" : `${n} podiums parfaits`),
    winners: (n: number) => (n === 1 ? "1 vainqueur trouvé" : `${n} vainqueurs trouvés`),
    /** Header of the points column, so the column can show bare figures (#706). */
    pointsColumn: "Pts",
    empty: "Pas encore de classement : il apparaît dès que les premiers résultats sont saisis.",
    /** A league member gone keeps their place (#1202). */
    departure: {
      left: "a quitté la ligue, points gardés",
      removed: "retiré de la ligue, points gardés",
    },
    departureNote:
      "Un membre parti garde sa place et ses points d'avant. Il ne compte plus les épreuves suivantes et sort des défis et du chambrage.",
    loading: "Chargement du classement…",
    error: "Le classement n'est pas disponible pour le moment. Réessaie dans un instant.",
  },
  playerCard: {
    open: (pseudo: string) => `Voir la fiche de ${pseudo}`,
    label: (pseudo: string) => `Fiche de ${pseudo}`,
    pseudo: "Pseudo",
    club: "Club",
    noClub: "Club non renseigné",
    rank: "Rang",
    rankOf: (rank: number, total: number) => `${ordinal(rank)} sur ${playersCount(total)}`,
    /** Reporting a pseudo from the card (#2388, boards/2380). */
    report: {
      open: "Signaler ce pseudo",
      already: "Tu as déjà signalé ce pseudo.",
      question: "Qu'est-ce qui ne va pas ?",
      reasons: {
        offensive: "Insultant ou choquant",
        impersonation: "Se fait passer pour quelqu'un",
        advertising: "Publicité",
      } satisfies Record<PseudoReportReason, string>,
      anonymous: "Ton nom n'est jamais montré à ce joueur.",
      send: "Envoyer le signalement",
      sending: "Envoi en cours…",
      sentTitle: "Signalement envoyé",
      sent: "Merci, c'est envoyé.",
      sentText: "L'équipe regarde ce pseudo et décide.",
    },
  },
  points: {
    line: (points: number) => gain(points),
    reasons: {
      winner: "Vainqueur trouvé",
      second: "2e trouvé",
      third: "3e trouvé",
      misplaced: (count: number) =>
        count === 1 ? "1 athlète mal placé" : `${count} athlètes mal placés`,
      perfect: "Podium parfait",
      flair: "Coup de flair",
      odds: (points: number) => `Cotes +${points}`,
      marks: (points: number) => `Perf juste +${points}`,
      none: "Aucun athlète sur le podium",
    },
  },
  manager: {
    title: "French Track Manager",
    /** The name of a side whose player left the league (#2954); push.mjs says the same. */
    playerLeft: "Joueur parti",
    /** On the league page, for those who stay (#2955): the season goes on with an empty team. */
    emptyTeam: "Équipe vide : elle marque 0",
    emptyTeams: (n: number) =>
      n <= 1
        ? "Un joueur est parti. Son équipe reste vide et marque 0 : la saison se joue quand même."
        : `${n} joueurs sont partis. Leurs équipes restent vides et marquent 0 : la saison se joue quand même.`,
    slogan: "Recrute tes athlètes. Construis ton équipe. Domine la saison.",
    back: "French Track Manager",
    /** A page of the league opened from an old link, a notification often (#1277). */
    pageGone:
      "Cette page n'existe plus (tour, journée ou compétition changés). Te voici sur ta ligue.",
    mine: "Mes ligues Manager",
    create: "Créer une ligue Manager",
    createTitle: "Créer une ligue Manager",
    createSubtitle: "Tu en deviens l'administrateur.",
    rulesNote:
      "Les règles (budget, quotas, alignement) sont celles de French Track Prono au moment de la création, et ne changent plus ensuite.",
    nameLabel: "Nom de la ligue",
    nameHint: "2 à 40 caractères.",
    publicLabel: "Ligue publique",
    publicHint: "Tout joueur peut s'inscrire tant qu'il reste des places. Sinon, sur invitation.",
    creating: "Création…",
    submit: "Créer la ligue",
    publicBadge: "Publique",
    privateBadge: "Privée",
    participantsCount: (n: number, target: number) => `${n} / ${target} participants`,
    adminBadge: "admin",
    participants: "Participants",
    leave: {
      hint: "Tu peux partir tant que le mercato n'a pas commencé.",
      locked:
        "Le mercato a commencé : tu ne peux plus quitter la ligue, mais un autre joueur peut reprendre ton équipe.",
      button: "Quitter la ligue",
      title: (league: string) => `Quitter ${league} ?`,
      confirm: (isPublic: boolean) =>
        `Ta place se libère pour quelqu'un d'autre et tes brouillons d'enchères sont effacés. Tu pourras revenir ${isPublic ? "depuis les ligues publiques" : "avec le code"}, s'il reste une place, tant que le mercato n'a pas commencé.`,
      submit: "Quitter la ligue",
      leaving: "Départ en cours…",
      stay: "Rester",
      done: "Tu as quitté la ligue.",
    },
    remove: {
      hint: "Tu as créé cette ligue. Tu peux la supprimer tant que le mercato n'a pas commencé.",
      button: "Supprimer la ligue",
      title: (league: string) => `Supprimer ${league} ?`,
      confirm: (others: number) =>
        others === 0
          ? "La ligue disparaît, et son code ne marchera plus. C'est définitif."
          : `La ligue disparaît pour ${others === 1 ? "l'autre participant, qui sera prévenu" : `les ${others} autres participants, qui seront prévenus`}. Son code ne marchera plus. C'est définitif.`,
      submit: "Supprimer la ligue",
      deleting: "Suppression en cours…",
      keep: "Garder la ligue",
      done: "La ligue est supprimée.",
    },
    /** Replacing a participant once the mercato is open (#1984). */
    replace: {
      button: "Me faire remplacer",
      /** On a participant's line, for the creator of the league. */
      other: (pseudo: string) => `Faire remplacer ${pseudo}`,
      title: "Me faire remplacer",
      titleOther: (pseudo: string) => `Remplacer ${pseudo}`,
      intro: "Le joueur choisi reprend toute ton équipe, avec ses points et sa place.",
      introOther: (pseudo: string) =>
        `Le joueur choisi reprend toute l'équipe de ${pseudo}, avec ses points et sa place.`,
      searchLabel: "Son pseudo",
      search: "Chercher",
      searching: "Recherche en cours…",
      searchHint: "Tape au moins 3 lettres. 5 joueurs au plus s'affichent.",
      results: "Joueurs trouvés",
      none: "Aucun joueur libre ne commence par ces lettres.",
      choose: "Choisir",
      chooseFor: (pseudo: string) => `Choisir ${pseudo}`,
      member: "Déjà dans la ligue",
      backToSearch: "Chercher un joueur",
      confirmTitle: (pseudo: string) => `Passer le témoin à ${pseudo} ?`,
      you: "Toi",
      yourPlace: "Ta place",
      yourPoints: "Tes points",
      yourTeam: "Ton équipe",
      place: "Place",
      points: "Points",
      team: "Équipe",
      roundsLeft: "Reste à jouer",
      rank: (rank: number, total: number) => `${rank}e sur ${total}`,
      pts: (n: number) => `${n} pts`,
      athletes: (n: number) => (n <= 1 ? `${n} athlète` : `${n} athlètes`),
      rounds: (left: number, total: number) =>
        left <= 1 ? `${left} journée sur ${total}` : `${left} journées sur ${total}`,
      wait: "Il a 48 heures pour accepter. Jusque-là, rien ne change : c'est toi qui joues.",
      waitOther: (pseudo: string) =>
        `Rien ne change avant sa réponse : ${pseudo} garde l'équipe et peut refuser.`,
      ownerToo: "Tu as créé la ligue : ton remplaçant en devient aussi le créateur.",
      ownerTooOther: (pseudo: string) =>
        `${pseudo} a créé la ligue : son remplaçant en devient aussi le créateur.`,
      send: "Envoyer l'invitation",
      sending: "Envoi en cours…",
      pendingTitle: "Remplacement demandé",
      pendingLeft: (pseudo: string, hours: number) =>
        `${pseudo} a encore ${hours} h pour répondre. En attendant, continue à jouer.`,
      pendingLeftOther: (invitee: string, hours: number, leaving: string) =>
        `${invitee} a encore ${hours} h pour répondre. En attendant, ${leaving} garde l'équipe.`,
      /** The creator invited (#2263): the player replaced may refuse until then. */
      pendingNotice: (invitee: string, leaving: string, when: string) =>
        `${leaving} est prévenu et peut refuser jusqu'au ${when}. Sans refus, ${invitee} pourra alors reprendre l'équipe.`,
      cancel: "Annuler l'invitation",
      cancelling: "Annulation en cours…",
      sent: "Invitation envoyée.",
      cancelled: "Invitation annulée.",
      notOpen: "Le mercato n'a pas commencé : on quitte la ligue, on ne se fait pas remplacer.",
      /** The invitee's screen. */
      invitationTitle: (pseudo: string) => `${pseudo} te passe le témoin`,
      invitationIntro: (league: string) =>
        `Prends son équipe dans la ligue ${league} et finis la saison à sa place.`,
      invitationOwner: "Tu deviens aussi le créateur de la ligue.",
      invitationHidden: (when: string) =>
        `Tu verras ses athlètes et son alignement après avoir accepté. Réponds avant ${when}.`,
      /** The invitee waits for the end of the notice (#2263). */
      invitationNotice: (pseudo: string, when: string) =>
        `${pseudo} est prévenu et peut encore refuser. Tu pourras prendre l'équipe à partir du ${when}.`,
      accept: "Prendre l'équipe",
      accepting: "Reprise en cours…",
      refuse: "Refuser",
      refusing: "Refus en cours…",
      refused: "Invitation refusée : rien ne change pour toi.",
      gone: "Cette invitation n'est plus valable : elle a expiré, a été annulée ou a déjà reçu sa réponse.",
      /** On the Manager home. */
      received: (pseudo: string, league: string) => `${pseudo} te passe le témoin dans ${league}.`,
      see: "Voir l'invitation",
      /** On the home page, under « received » (#2271). */
      answerBefore: (when: string) => `Réponds avant ${when}.`,
      /** On the home page of the player the creator wants replaced (#2263). */
      noticeTitle: (league: string) => `Le créateur de ${league} veut te faire remplacer`,
      noticeBody: (invitee: string, when: string) =>
        `Tu n'as pas validé d'alignement ces dernières journées. Sans refus de ta part, ${invitee} pourra reprendre ton équipe à partir du ${when}.`,
      keep: "Garder mon équipe",
      keeping: "Refus en cours…",
      kept: "C'est noté : tu gardes ton équipe.",
      /** On the league once the team is taken. */
      taken: "L'équipe est à toi : fais ton alignement pour la prochaine journée.",
      takeover: (pseudo: string | null, day: string) =>
        pseudo ? `a repris l'équipe de ${pseudo} le ${day}` : `a repris une équipe le ${day}`,
      batonLabel: "Passage de témoin",
    },
    ready: "Tout le monde est là : le mercato peut être lancé.",
    awaited: (n: number) => (n <= 1 ? "Encore 1 joueur attendu." : `Encore ${n} joueurs attendus.`),
    opensAt: (when: string) =>
      `Le mercato s'ouvrira le ${when} (heure de Paris) si tous les joueurs sont là ; sinon il attendra.`,
    /** The status of an open mercato: its round under way (#925). */
    mercatoRound: (round: number, when: string) =>
      `Tour ${round} en cours jusqu'au ${when} (heure de Paris).`,
    mercatoOver: "Mercato terminé.",
    /** An instant in Paris time: « samedi 10 janvier à 20:00 ». */
    when: (iso: string) =>
      new Date(iso).toLocaleString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Paris",
      }),
    inviteTitle: "Inviter des amis",
    /** Shown in place of the code when every place is taken (#2204). */
    inviteFull: "Ligue complète",
    mercatoTitle: "Régler le mercato",
    mercatoHint: "Seul le créateur règle le mercato, jusqu'à son lancement.",
    competitionsLabel: "Compétitions de la saison",
    competitionsHint:
      "Parmi celles qui n'ont pas encore commencé. S'il y en a assez, vous vous affrontez deux fois, sinon une seule.",
    /** The number of players, chosen by the creator before the competitions (#2100). */
    playersLabel: "Nombre de joueurs",
    playersHint: "Toi compris. Tu peux le changer jusqu'au lancement du mercato.",
    playersOption: (n: number) => `${n} joueurs`,
    tileCompetitions: "compétitions",
    tileBonus: "bonus",
    /** The format of a season (#2100): « Aller simple » or « Aller-retour ». */
    formatName: FORMAT_NAME,
    formatDuels: (duels: number) => `${duels} ${duels <= 1 ? "duel" : "duels"} chacun`,
    formatNotYet: "Pas encore",
    formatMissing: (missing: number) => `il en manque ${missing}`,
    competitionsNone:
      "Il n'y a pas assez de compétitions à venir pour ce nombre de joueurs : reviens quand le calendrier sera complété.",
    competitionsEditLabel: "Compétitions de la saison",
    competitionsEditHint:
      "Tu peux changer le nombre de joueurs et les compétitions jusqu'au lancement du mercato, jamais sous le nombre d'inscrits.",
    /** « 9 compétitions, 6 joueurs, aller simple » (#2100). */
    seasonFormat: (competitions: number, players: number, legs: 1 | 2) =>
      `${competitions} ${competitions <= 1 ? "compétition" : "compétitions"}, ${players} joueurs, ${legs === 1 ? "aller simple" : "aller-retour"}`,
    /** « Chacun affronte les autres une fois : 5 journées, puis 4 bonus sans duel. » */
    seasonPhrase,
    /** How many more competitions make a home-and-away (#2100). */
    seasonToHomeAndAway: (missing: number) =>
      `Ajoute ${missing} ${missing <= 1 ? "compétition" : "compétitions"} pour un aller-retour.`,
    seasonTooFew: (missing: number, players: number) =>
      `Il manque ${missing} ${missing <= 1 ? "compétition" : "compétitions"} pour que ${players} joueurs s'affrontent.`,
    /** The league page before the launch (#2100): the format, for every participant. */
    formatPlayers: (players: number, competitions: number) =>
      `${players} joueurs, ${competitions} ${competitions <= 1 ? "compétition" : "compétitions"}`,
    formatTitle: "Format de la saison",
    formatMayChange: "Ce format peut encore changer jusqu'au lancement du mercato.",
    /** The same phrase before joining (#2100): « Aller simple. Chacun affronte… ». */
    formatSentence: (legs: 1 | 2, duelDays: number, bonusDays: number) =>
      `${FORMAT_NAME[legs]}. ${seasonPhrase(legs, duelDays, bonusDays)}`,
    formatTooFew: (missing: number) =>
      `Il manque ${missing} ${missing <= 1 ? "compétition" : "compétitions"} pour lancer le mercato.`,
    toSingleRoundTitle: "La ligue est passée en aller simple",
    toSingleRoundBody: (players: number) =>
      `Il faut ${seasonRounds(players, 2)} compétitions pour que ${players} joueurs s'affrontent deux fois.`,
    /** Competitions of the league that started before its mercato (#2818). */
    competitionsStarted: (count: number, names: string) =>
      count === 1
        ? `${names} a déjà commencé : elle ne compte plus. Elle sera retirée quand tu enregistreras.`
        : `Ces compétitions ont déjà commencé et ne comptent plus : ${names}. Elles seront retirées quand tu enregistreras.`,
    saveCompetitions: "Enregistrer les compétitions",
    competitionsSaved: "Compétitions enregistrées.",
    /** The custom mercato ends less than 1 hour before the first competition. */
    seasonMissed: (missed: string, when: string, next: string | null) =>
      `Ton mercato finira après le début de ${missed} (le ${when}). Elle ne comptera pas${next ? ` : la saison commencera à ${next}` : ""}.`,
    seasonShort:
      "Il ne reste plus assez de compétitions pour que chacun affronte les autres : ajoute une compétition, baisse le nombre de joueurs ou raccourcis le mercato pour pouvoir le lancer.",
    startsAtLabel: "Début du mercato (heure de Paris)",
    startsAtHint:
      "Le mercato s'ouvre à cette heure si et seulement si tous les joueurs sont là. Laisse vide pour le lancer toi-même.",
    roundsLabel: "Durée des tours",
    roundsAuto: (first: number, next: number, long = 1) =>
      `Automatique, règles French Track (${roundDurations(first, next, long)})`,
    roundsCustom: "Personnalisé",
    firstRoundLabel: "1er tour",
    nextRoundsLabel: "Tours suivants",
    hours: (n: number) => `${n} h`,
    calendarTitle: "Calendrier des tours",
    /** The deadline of the mercato: the start of the season (#1166). */
    mercatoDeadline: (when: string) =>
      `Le mercato se termine au plus tard le ${when} (heure de Paris), au début de la saison. D'ici là, un nouveau tour s'ouvre à la fin de chaque tour, tant qu'un joueur n'a pas fini son mercato.`,
    calendarRound: (n: number, hours: number) => `Tour ${n}, ${hours} h`,
    calendarEnds: (when: string) => `jusqu'au ${when}`,
    calendarPast: "terminé",
    calendarCurrent: "en cours",
    saveMercato: "Enregistrer les réglages",
    savingMercato: "Enregistrement…",
    mercatoSaved: "Réglages enregistrés.",
    launch: "Lancer le mercato maintenant",
    launching: "Lancement…",
    launchWaiting: (n: number) =>
      n <= 1 ? "Encore 1 joueur attendu" : `Encore ${n} joueurs attendus`,
    rules: "Règles de la ligue",
    /** The rules of the league in a sheet (#1036), read in the rules frozen at its creation. */
    rulesOpen: "Voir les règles de la ligue",
    rulesSections: {
      competition: "À chaque compétition",
      substitutions: "Remplacements",
      points: "Points",
      season: "Saison",
    },
    gameSeason: (season: string) => `Saison ${season}`,
    budget: (n: number) => `${n} crédits de budget`,
    minTeamSize: (n: number) => `Équipes d'au moins ${n} athlètes, sans maximum`,
    lineup: (starters: number, perFamily: number, bench: number, families: string) =>
      `${starters} titulaires (${perFamily} par famille : ${families}) et ${bench} remplaçants rangés`,
    reserve: "Le reste de l'équipe est en réserve : il ne joue pas, même en dernier recours.",
    discipline: "Une discipline par athlète aligné : seule celle-là compte.",
    forgotten:
      "Oubli d'alignement : ton dernier alignement est repris, avec les athlètes engagés ; sans alignement précédent, 0 point.",
    forfeitRule:
      "R : un titulaire DNS, DNF ou DQ laisse sa place à son remplaçant désigné, sinon au premier remplaçant de sa famille sur le banc ; sinon 0 point.",
    tacticalRule:
      "Remplacement tactique (T) : si le titulaire fait moins bien que son seuil, son remplaçant entre et c'est sa marque qui compte.",
    substituteRule:
      "Un remplaçant ne sert qu'à un titulaire de la même famille, homme ou femme ; un réserviste ne remplace jamais.",
    tables: (divisor: number) =>
      `Chaque marque est convertie par les tables World Athletics, puis divisée par ${divisor} (arrondi en dessous).`,
    bonusTable: "Bonus, ajoutés tout seuls",
    bonusName: {
      first: "1re place en finale",
      second: "2e place en finale",
      third: "3e place en finale",
      personal_best: "Record perso (PB)",
      season_best: "Meilleure marque de la saison (SB)",
      national_record: "Record national (RN)",
      area_record: "Record continental (RC)",
      world_record: "Record du monde (RM)",
    },
    bonusValue: (n: number) => `+${pts(n)}`,
    noPredictions: "Les pronos ne comptent pas dans le Manager.",
    duels: "Confrontations : victoire 3 points, nul 1, défaite 0",
    competitions: (n: number) =>
      `${n} ${n <= 1 ? "compétition éligible" : "compétitions éligibles"}`,
    /** A day in Paris time: « samedi 10 janvier ». */
    day: (iso: string) =>
      new Date(iso).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Paris",
      }),
    publicTitle: "Ligues publiques",
    publicEmpty: "Aucune ligue publique avec des places libres pour l'instant.",
    publicNoOther: "Pas d'autre ligue publique avec des places libres pour l'instant.",
    joinLeague: (name: string) => `Rejoindre la ligue ${name}`,
    join: "Rejoindre",
    joining: "…",
    joinWithCode: "Rejoindre avec un code",
    /** The place bib at the head of a league page (#1482). */
    placeLabel: (rank: number, total: number, points: number) =>
      `Ta place : ${rank === 1 ? "1er" : `${rank}e`} sur ${total}, ${points} pts`,
    placeOf: (total: number, points: number) => `sur ${total}, ${points} pts`,
    /** The code typed on the Manager home (#1482). */
    joinCodeTitle: "Rejoindre une ligue",
    joinCodePlaceholder: "Code d'invitation",
    joinCodeSubmit: "Rejoindre",
    joinChecking: "Vérification…",
    joinTitle: "Rejoindre une ligue Manager",
    joinSubtitle: "Avec le code ou le lien reçu du créateur.",
    codeLabel: "Code d'invitation",
    codeHint: "6 caractères, par exemple K7M 2QX.",
    joinSubmit: "Rejoindre la ligue",
    /** An invite link to a league closed to newcomers (#781): why, then where to go. */
    joinClosedNext: "Voir les autres ligues",
    shareText: (name: string) => `Rejoins ma ligue French Track Manager « ${name} »`,
    catalogueLink: "Catalogue du mercato",
    /** The links to the screens of a Manager league, on its « Saison » tab (#926). */
    screens: "Écrans de la ligue",
    /** The « Fil » tab of a Manager league (#875); its label is messages.leagues.tabs.feed. */
    feed: {
      season: "Saison",
      empty:
        "Rien encore. Le fil raconte les athlètes gagnés à chaque tour du mercato, les duels et les badges.",
      toMercato: "Voir le mercato",
    },
    /**
     * The presentation of the Manager (#616, #802): three screens, at the first visit then on
     * demand. The figures (budget, players, scale) live in the rules of the league.
     */
    tutorial: {
      label: "Comment ça marche",
      progress: (step: number, total: number) => `Comment ça marche, ${step} / ${total}`,
      stepLabel: (step: number, total: number) => `Étape ${step} sur ${total}`,
      skip: "Passer",
      skipLabel: "Passer la présentation",
      navLabel: "Étapes de la présentation",
      previous: "Précédent",
      next: "Suivant",
      open: "Comment ça marche ?",
      steps: [
        {
          title: "Deviens manager",
          text: "Recrute des athlètes, aligne-les à chaque compétition et affronte tes amis.",
        },
        {
          title: "Une saison en deux temps",
          text: "D'abord le mercato : tu recrutes ton équipe aux enchères. Puis les journées : à chaque compétition, tu affrontes un ami.",
        },
        {
          title: "À toi de jouer",
          text: "Crée ta ligue et invite tes amis, ou rejoins la leur avec un code.",
        },
      ],
    },
  },
  catalogue: {
    noMark: "pas de marque",
    title: "Catalogue du mercato",
    subtitle: "Les athlètes à recruter, avec leur prix de départ.",
    search: "Rechercher un athlète",
    searchPlaceholder: "Nom, pays ou discipline",
    filters: "Filtres du catalogue",
    all: "Tous",
    sexes: { F: "Femmes", M: "Hommes" },
    sexShort: { F: "F", M: "H" },
    availableOnly: "Disponibles",
    inBudget: "Dans mon budget",
    bidsOnly: "Mes enchères",
    clearFilters: "Effacer les filtres",
    /** The button over the list and the title of its sheet (#2067); the number of filters follows the word. */
    filtersSheet: "Filtres",
    filtersCount: (count: number) => `Filtres, ${count} ${count > 1 ? "actifs" : "actif"}`,
    /** The apply button of the sheet; « Voir les athlètes » while the number is being counted. */
    seeAthletes: (count: number | null) =>
      count === null ? "Voir les athlètes" : `Voir les ${athletesCount(count)}`,
    sortLabel: "Trier",
    sorts: {
      price_desc: "Prix ↓",
      price_asc: "Prix ↑",
      participation: "Participation",
      name: "Nom",
    },
    participationLabel: "Participation",
    participationFilters: { all: "Tous", regular: "Réguliers", rare: "Courent rarement" },
    /** Under the title: the season the participation is read in (#1266). */
    participationSeason: (season: string, current: string) =>
      season === current
        ? `Participation comptée sur la saison ${season}.`
        : `Participation comptée sur la saison ${season} : la saison ${current} n'a pas encore 3 compétitions du jeu.`,
    familyLabel: "Famille",
    families: {
      sprint: "Sprint",
      distance: "Demi-fond/fond",
      field: "Concours",
      jumps: "Sauts",
      throws: "Lancers",
    },
    disciplineLabel: "Épreuve",
    sexLabel: "Sexe",
    /**
     * What a family of the team under construction still lacks, the same words on the family
     * chips, « Mon équipe en construction » and « Mes enchères par famille » (#1087, #1168).
     */
    gap: {
      /** « F 1/1 »: a sex against its minimum in the family. */
      sex: (sex: "F" | "M", have: number, min: number) =>
        `${sex === "F" ? "F" : "H"} ${have}/${min}`,
      line: (name: string, have: number, need: number) => `${name} ${have} sur ${need}`,
      sexLabel: (sex: "F" | "M", have: number, min: number) =>
        `${sex === "F" ? "femmes" : "hommes"} ${have} sur ${min}`,
      /** « 1 H manquant », « 1 F et 1 H manquants », « 3 manquants dont 1 F ». */
      missing: (missing: number, sexes: { sex: "F" | "M"; missing: number }[]) => {
        const plural = missing > 1 ? "s" : "";
        const who = sexes.map((s) => `${s.missing} ${s.sex === "F" ? "F" : "H"}`).join(" et ");
        if (sexes.length > 0 && sexes.reduce((n, s) => n + s.missing, 0) === missing)
          return `${who} manquant${plural}`;
        return `${missing} manquant${plural}${who ? ` dont ${who}` : ""}`;
      },
      tooMany: { M: "trop d'hommes", F: "trop de femmes" },
      /** A family chip: its name and what it lacks, or a tick once complete. */
      chip: (name: string, gap: string | null, done: boolean) =>
        done ? `${name} (fait)` : gap ? `${name}, ${gap}` : name,
      done: "complète",
    },
    found: athletesCount,
    empty: "Aucun athlète ne correspond.",
    emptyCatalogue: "Le catalogue est vide : l'admin n'a encore donné de prix à aucun athlète.",
    pb: "PB",
    sb: "SB",
    price: (n: number) => `${n} cr.`,
    priceLabel: (n: number) => `Prix de départ : ${n} crédits`,
    taken: "Recruté",
    previous: "‹ Précédents",
    next: "Suivants ›",
    page: (page: number, of: number) => `Page ${page} sur ${of}`,
    budgetTitle: "Mon budget",
    budget: "Budget",
    spent: "Dépensé",
    reserved: "Réservé",
    left: "Disponible",
    roundEndsIn: "Fin du tour dans",
    noTeam: "Aucun athlète remporté pour l'instant.",
    /** « Mon équipe en construction » (#1037): the card under the catalogue until the mercato ends. */
    build: {
      title: "Mon équipe en construction",
      count: (have: number, target: number) => `${have}/${target}`,
      progress: (have: number, target: number) => `${have} athlètes sur ${target}`,
      /** What is still missing, in one sentence: families first, then the credits per athlete. */
      missing: (gaps: string[], left: number, missing: number, perMissing: number | null) => {
        const credits =
          perMissing === null
            ? ""
            : ` Reste ${left} crédits, soit ${perMissing} par athlète manquant.`;
        if (gaps.length === 0 && missing === 0)
          return "Ton équipe est complète : tu peux passer à l'alignement.";
        if (gaps.length === 0)
          return `Il te manque ${missing} athlète${missing > 1 ? "s" : ""}.${credits}`;
        return `À compléter : ${gaps.join(", ")}.${credits}`;
      },
      /** Bids count in the team under construction, apart from the athletes won (#1088). */
      withBids: (bidding: number) =>
        bidding === 1 ? "dont 1 enchère en cours" : `dont ${bidding} enchères en cours`,
      overBudget: "Tes enchères et tes athlètes dépassent le budget.",
    },
    /** Recap of the round's bids by family, on top of the mercato (#1088). */
    bidsRecap: {
      title: "Mes enchères par famille",
      won: (n: number) => `${n} gagné${n > 1 ? "s" : ""}`,
      bids: (n: number) => `${n} enchère${n > 1 ? "s" : ""}`,
      none: "Aucune enchère pour l'instant : choisis des athlètes dans le catalogue.",
      /** The bar kept on top of the catalogue while scrolling (#1168); it opens the recap. */
      bar: "Mes enchères",
      barTodo: (n: number) =>
        n === 0
          ? "Toutes les familles sont complètes"
          : `${n} famille${n > 1 ? "s" : ""} à compléter`,
      engaged: (engaged: number, budget: number) => `${engaged} / ${budget} cr.`,
      committed: (engaged: number, budget: number) => `Budget engagé : ${engaged} / ${budget} cr.`,
      overBudget: "Budget dépassé : retire une offre.",
    },
    /** The quotas of the league in a sentence (#2219). */
    quota: {
      women: (n: number) => `${n} femme${n > 1 ? "s" : ""}`,
      men: (n: number) => `${n} homme${n > 1 ? "s" : ""}`,
      athletes: (n: number) => `${n} athlète${n > 1 ? "s" : ""}`,
      same: (what: string) => `Prends au moins ${what} dans chaque famille.`,
      differ: (parts: string[]) => `Au moins : ${parts.join(" ; ")}.`,
      family: (family: string, what: string) => `${family}, ${what}`,
    },
    /** The four cards of the first mercato (#1037); then on demand from « Comment ça marche ? ». */
    firstMercato: {
      label: "Premier mercato",
      progress: (step: number, total: number) => `Premier mercato, ${step} sur ${total}`,
      skip: "Passer",
      skipLabel: "Passer le guide du premier mercato",
      previous: "Précédent",
      next: "Suivant",
      done: "C'est parti",
      open: "Comment ça marche ?",
      steps: [
        {
          title: "Ton budget",
          text: (budget: number) =>
            `Tu as ${budget} crédits pour toute la saison. Chaque athlète a un prix de départ : tu mises au moins ce prix.`,
        },
        {
          title: "Enchères secrètes",
          text: () =>
            "Tes mises sont secrètes. À la fin du tour, tout est révélé : le plus haut enchérisseur remporte l'athlète.",
        },
        {
          title: "Couvre toutes les familles",
          /** `quota`: the sentence of `quotaSentence`, empty when no family asks for anyone. */
          text: (perFamily: number, families: string, quota: string) =>
            `Le stade a ${perFamily} places par famille : ${families}.${quota ? ` ${quota}` : ""}`,
        },
        {
          title: (minTeamSize: number) => `Vise ${minTeamSize} athlètes`,
          text: (starters: number, bench: number) =>
            `${starters} titulaires et ${bench} remplaçants. Garde des crédits pour les athlètes qu'il te reste à recruter.`,
        },
      ],
    },
    wonIn: (round: number) => `tour ${round}`,
    secret:
      "Tes offres restent secrètes jusqu'à la fin du tour : les autres participants ne voient ni tes offres, ni leur nombre. Puis toutes les offres du tour sont révélées. La dernière offre compte.",
    myBids: "Mes offres",
    noBids: "Aucune offre pour l'instant.",
    /** « Mes offres » once a round is closed (#1606): never a state of the bids while it is open. */
    closedRound: {
      title: (round: number) => `Résultat du tour ${round}`,
      won: "gagnée",
      lost: "perdue",
      line: (name: string, won: boolean) => `${name} : offre ${won ? "gagnée" : "perdue"}`,
    },
    beforeMercato: "Avant le mercato",
    opensIn: "Ouverture dans",
    opensLater: "Date d'ouverture à venir",
    participants: (n: number) => (n <= 1 ? `${n} participant` : `${n} participants`),
    justJoined: (pseudo: string) => `${pseudo} vient de rejoindre la ligue`,
    prepare: "Prépare tes choix : les enchères s'ouvrent au lancement.",
    mercatoOver: "Le mercato de cette ligue est clos : les équipes sont faites.",
    /** « J'ai fini ce tour » (#1084): the round closes once every participant is done. */
    finishRound: "J'ai fini ce tour",
    finishRoundHint: "Fini avant l'heure ? Dis-le : le tour se clôt dès que tout le monde a fini.",
    finishConfirm:
      "Tu ne pourras plus enchérir ni changer tes offres pendant ce tour. Le tour se clôt quand tout le monde a fini, ou à l'heure prévue.",
    finishYes: "Oui, j'ai fini",
    finishing: "Envoi en cours…",
    /** Once the player finished the round: who the league still waits for (#1168). */
    roundDone: (waiting: string[]) => {
      if (waiting.length === 0) return "Tour terminé.";
      const names =
        waiting.length <= 3 ? waiting : [...waiting.slice(0, 2), `${waiting.length - 2} autres`];
      const list =
        names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
      const of = /^[aeiouyàâäéèêëîïôöùûü]/i.test(list) ? "d'" : "de ";
      return `Tour terminé. En attente ${of}${list}.`;
    },
    /** Who finished the open round, and who is still bidding: their state only (#1168). */
    roundStatus: {
      title: (round: number) => `Tour ${round} : qui a fini ?`,
      finished: "a fini",
      playing: "en cours",
      me: "toi",
      count: (finished: number, members: number) => `${finished}/${members}`,
    },
    /** « J'ai fini mon mercato » (#1166): only with a compliant team. */
    closeMine: "J'ai fini mon mercato",
    closeMineHint:
      "Ton équipe te convient ? Termine ton mercato : on ne t'attend plus pour clore les tours.",
    closeMineConfirm:
      "Tu n'enchériras plus jusqu'au début de la saison. Tes offres en cours seront traitées à la fin du tour.",
    closeMineYes: "Oui, j'ai fini mon mercato",
    closeMineBlocked: (missing: string) => `Pas encore : ton équipe n'est pas conforme. ${missing}`,
    mercatoDone:
      "Ton mercato est terminé : voici ton équipe. Le mercato de la ligue se clôt quand tout le monde a fini, au plus tard au début de la saison.",
    /** The draft of bids, from joining the league to the end of round 1 (#1167). */
    draft: {
      title: "Mon brouillon",
      notOpen: "Mercato pas encore ouvert : ton brouillon est gardé.",
      notOpenHint:
        "Prépare tes offres dans le catalogue. À l'ouverture, tu les retrouves ici : il te restera à valider ton brouillon.",
      ready:
        "Ton brouillon t'attend. Change une ligne si besoin, puis valide-le : il devient tes offres du tour 1. Non validé à la fin du tour 1, il ne compte pas.",
      secret: "Ton brouillon est secret : personne d'autre ne le voit.",
      empty: "Aucune offre préparée pour l'instant : choisis des athlètes dans le catalogue.",
      reserved: "Préparé",
      validate: "Valider mon brouillon",
      validating: "Validation en cours…",
      validated: "Brouillon validé : tes offres du tour 1 sont dans « Mes offres ».",
      setAsideTitle: "Lignes écartées",
      setAside: (name: string, why: string) => `${name} : ${why}`,
      /** A line set aside whose athlete left the catalogue: its name is no longer known. */
      unknownAthlete: "Un athlète retiré du catalogue",
      line: (n: number) => `Mon brouillon : ${n} cr.`,
      prepare: "Préparer",
      prepareOn: (name: string) => `Préparer une offre sur ${name}`,
      changeOn: (name: string) => `Modifier mon brouillon sur ${name}`,
      amountLabel: (name: string) => `Mon brouillon sur ${name}, en crédits`,
    },
    myBid: (n: number) => `Mon offre : ${n} cr.`,
    bidLabel: (name: string) => `Mon offre sur ${name}, en crédits`,
    less: "Baisser mon offre d'un crédit",
    more: "Monter mon offre d'un crédit",
    bid: "Enchérir",
    bidOn: (name: string) => `Enchérir sur ${name}`,
    change: "Modifier",
    changeOn: (name: string) => `Modifier mon offre sur ${name}`,
    confirm: "Valider",
    cancel: "Annuler",
    withdraw: "Retirer",
    bidding: "Envoi en cours…",
    /** What is left of the budget after this bid, and the secret (#1483). */
    leftAfter: (n: number) => `Reste après enchère : ${n} cr.`,
    othersCantSee: "Les autres ne voient pas ton montant.",
    /** The bid sheet over the list, and its confirmation in place (#1483). */
    sheet: {
      title: (name: string) => `Enchère sur ${name}`,
      startPrice: (n: number) => `Prix de départ : ${n} cr.`,
      saved: (n: number) =>
        `Offre enregistrée : ${n} cr. Elle reste secrète jusqu'à la fin du tour.`,
      savedDraft: (n: number) => `Choix gardé : ${n} cr.`,
      withdrawn: "Offre retirée.",
    },
    /** A family chip with the number of athletes it holds (#1483). */
    familyCount: (name: string, count: number) => `${name} ${count}`,
    /** The three tiles of the budget and the families of « Ton équipe se monte » (#1483). */
    tiles: { left: "Disponible", reserved: "Réservé", spent: "Dépensé" },
    teamGrows: "Ton équipe se monte",
    signed: "Déjà signés",
    familyMin: (have: number, need: number) => `${have} sur ${need}`,
    familyOk: "Famille complète",
    familyTodo: "À compléter",
  },
  roundReveal: {
    title: "L'heure de vérité",
    subtitle: (round: number) => `Fin du tour ${round} : tes offres`,
    hiddenLabel: "Offre cachée",
    yourBid: (n: number) => `Ton offre : ${n} cr`,
    won: "GAGNÉ",
    lost: "PERDU",
    wonLine: (n: number) => `${n} crédits, à toi pour la saison`,
    lostLine: (pseudo: string, n: number) => `${pseudo} l'a eu à ${n} cr`,
    cardLabel: (name: string, won: boolean) => `${name} : ${won ? "gagné" : "perdu"}`,
    you: "Toi",
    winnerMark: "gagnant",
    revealNext: "Révéler la suivante",
    revealAll: "Tout révéler",
    noBid: "Tu n'as fait aucune offre pendant ce tour.",
    tally: "Mon bilan du tour",
    tallyWon: "Offres gagnées",
    tallyAthletes: "Athlètes",
    tallyLeft: "Crédits restants",
    ratio: (n: number, of: number) => `${n}/${of}`,
    seeAll: "Voir toutes les enchères du tour",
    allTitle: (round: number) => `Toutes les enchères du tour ${round}`,
    offers: (n: number) => (n <= 1 ? "seule offre" : `${n} offres`),
    empty: "Personne n'a fait d'offre pendant ce tour.",
    backToMercato: "Retour au mercato, tour suivant",
    backingToMercato: "Retour au mercato en cours…",
    seeTeam: "Voir mon équipe",
    roundsTitle: "Résultats des tours",
    roundLink: (round: number) => `Tour ${round}`,
  },
  /** The finished mercato read again, round by round (#1089); its title is also the league's link. */
  mercatoReview: {
    title: "Revoir le mercato",
    subtitle: "Qui a enchéri sur quel athlète, combien, à chaque tour.",
    rounds: "Tours du mercato",
    empty: "Personne n'a fait d'offre pendant le mercato.",
    toTeam: "Voir mon équipe",
  },
  team: {
    title: "Mon équipe",
    subtitle: "Tes athlètes pour toute la saison.",
    link: "Mon équipe",
    summary: "Résumé de mon équipe",
    athletes: "Effectif",
    count: athletesCount,
    spent: "Dépensé",
    left: "Restant",
    athletesUnit: "athlètes",
    creditsUnit: "cr.",
    fixed: "Équipe fixe pour la saison",
    notFixed: "Le mercato n'est pas fini : ton équipe peut encore changer.",
    empty: "Aucun athlète dans ton équipe pour l'instant.",
    /** The Manager families (#1017, #2099), as the team page groups the cards. */
    groups: {
      sprint: "Sprint et haies",
      distance: "Demi-fond et fond",
      field: "Concours : sauts et lancers",
      jumps: "Sauts et épreuves combinées",
      throws: "Lancers",
    },
    codes: {
      sprint: "SPR",
      distance: "DEM",
      field: "CON",
      jumps: "SAU",
      throws: "LAN",
    },
    /** Under the minimum size at the close of the mercato (#607). */
    short: (count: number, minimum: number) =>
      `Ton équipe compte ${count} ${count <= 1 ? "athlète" : "athlètes"} au lieu de ${minimum}.`,
    /** What a team misses of its quotas at the close of the mercato (#1165). */
    nonCompliant: {
      title: "Équipe non conforme",
      /** « une lanceuse », « des sprinteurs »: by sex, or in all for a family (`all`). */
      lacks: {
        F: {
          sprint: "une sprinteuse",
          distance: "une coureuse de demi-fond ou de fond",
          field: "une sauteuse ou une lanceuse",
          jumps: "une sauteuse",
          throws: "une lanceuse",
        },
        M: {
          sprint: "un sprinteur",
          distance: "un coureur de demi-fond ou de fond",
          field: "un sauteur ou un lanceur",
          jumps: "un sauteur",
          throws: "un lanceur",
        },
        all: {
          sprint: "des sprinteurs",
          distance: "des coureurs de demi-fond ou de fond",
          field: "des sauteurs ou des lanceurs",
          jumps: "des sauteurs",
          throws: "des lanceurs",
        },
      },
      why: (lacks: string[]) => {
        const list =
          lacks.length <= 1
            ? (lacks[0] ?? "")
            : `${lacks.slice(0, -1).join(", ")} et ${lacks[lacks.length - 1]}`;
        return `Il te manque ${list} : il n'en restait plus de libre à la fin du mercato.`;
      },
    },
    playsAnyway: "Tu joues quand même.",
    cardLabel: (name: string, discipline: string, paid: number) =>
      `${name}, ${discipline}, payé ${paid} crédits`,
    /** A card of a head-to-head (#605): the athlete's points, sporting bonuses included. */
    scoredCardLabel: (name: string, discipline: string, points: number | null, bonus: number) =>
      `${name}, ${discipline}, ${points === null ? "points à venir" : pts(points)}${bonus > 0 ? `, dont ${bonus} de bonus` : ""}`,
    absent: "Absent·e",
  },
  lineup: {
    title: "Mon alignement",
    /** « Match aller » (#1459): shown on a return-leg lineup once the first leg is played. */
    firstLeg: {
      title: "Match aller",
      outcome: { win: "Victoire", draw: "Nul", loss: "Défaite" } as Record<
        "win" | "draw" | "loss",
        string
      >,
      line: (opponent: string, mine: number, theirs: number) =>
        `contre ${opponent} : ${mine} – ${theirs}`,
    },
    /** « Ton premier alignement » (#1037): shown until a lineup has been validated in the league. */
    first: {
      title: "Ton premier alignement",
      subtitle: "Quatre étapes, cochées au fil de l'eau.",
      steps: {
        starters: "Choisis tes titulaires",
        bench: "Place tes remplaçants",
        tactical: "Un remplacement tactique, si tu veux",
        validate: "Valide avant le verrou",
      },
      optional: "facultatif",
      done: (label: string) => `${label}, fait`,
      todo: (label: string) => `${label}, à faire`,
      forgot: "Un oubli ? On reprend ton dernier alignement.",
      go: "Aller à l'étape en cours",
      rules: "Comment sont calculés les points ?",
      rulesTitle: "Comment sont calculés les points ?",
      rulesLines: (divisor: number, win: number) => [
        `Chaque titulaire marque les points World Athletics de sa marque, divisés par ${divisor}.`,
        `Des bonus s'ajoutent : ${win > 0 ? `victoire (+${win}), ` : ""}record personnel, record de saison, records.`,
        "Un remplaçant entre si un titulaire de sa famille ne participe pas, ou selon ton remplacement tactique.",
        "Après le verrou, plus de changement : un oubli reprend ton dernier alignement.",
      ],
      close: "Fermer",
    },
    subtitle: "Aligne tes athlètes avant chaque compétition.",
    link: "Mon alignement",
    competitions: "Compétitions éligibles",
    noCompetition: "Aucune compétition éligible dans cette ligue pour l'instant.",
    status: { todo: "À aligner", validated: "Validé", locked: "Verrouillé" },
    places: (filled: number, total: number) => `${filled}/${total}`,
    placesLabel: (filled: number, total: number) => `${filled} places remplies sur ${total}`,
    stadium: "Titulaires",
    tag: { todo: "À valider", validated: "Validé", locked: "Verrouillé" },
    legend: "R remplaçant prévu, T remplacement tactique. Touche une place pour la régler.",
    /** The average of an athlete in the league and their form (#1457), read aloud. */
    formLabel: (average: number | null, form: (number | null)[]) =>
      average === null
        ? "Pas encore de journée jouée"
        : `Moyenne ${average} points. Forme, de la plus ancienne à la dernière journée : ${form
            .map((p) => (p === null ? "absent" : `${p} points`))
            .join(", ")}`,
    spotNote: (substitute: string | null, threshold: string | null) =>
      [substitute && `R ${substitute}`, threshold && `T ${threshold}`].filter(Boolean).join(" "),
    place: {
      sprint: "Sprint et haies",
      distance: "Demi-fond et fond",
      field: "Concours",
      jumps: "Sauts",
      throws: "Lancers",
    },
    /** The families of a league in a sentence: « sprint et haies, demi-fond et fond, concours ». */
    familyList: (names: string[]) => names.join(", ").toLowerCase(),
    /** The name of a family written on the stadium (#2099). */
    zone: {
      sprint: "Sprint et haies",
      distance: "Demi-fond et fond",
      field: "Concours",
      jumps: "Sauts",
      throws: "Lancers",
    },
    choose: "Choisir",
    emptyPlace: (place: string) => `Place ${place}, vide`,
    takenPlace: (place: string, name: string) => `Place ${place} : ${name}, changer`,
    lockedPlace: (place: string, name: string) => `Place ${place} : ${name}`,
    unfillablePlace: (place: string) => `Place ${place} : aucun athlète de ton équipe disponible`,
    nobody: "Aucun athlète engagé",
    add: "+",
    bench: "Mon banc",
    planned: "Mes remplaçants prévus",
    plannedLine: (starter: string, substitute: string, threshold: string | null) =>
      threshold
        ? `${substitute} remplace ${starter} si besoin, seuil ${threshold}`
        : `${substitute} remplace ${starter} s'il ne participe pas`,
    benchOrder: "Dans l'ordre d'entrée",
    benchCount: (count: number, size: number) => `${count}/${size}`,
    benchEmpty: "Banc vide : mets des remplaçants depuis la réserve.",
    noBench: "Pas de banc dans cette ligue : seuls les titulaires jouent.",
    rank: (n: number) => `Remplaçant n° ${n}`,
    role: (
      role:
        | { kind: "threshold"; starter: string; threshold: string; sense: ThresholdSense }
        | { kind: "absent"; starter: string }
        | { kind: "bench" },
    ) =>
      role.kind === "bench"
        ? "Banc"
        : role.kind === "absent"
          ? `Remplace ${role.starter} s'il ne participe pas`
          : `Remplace ${role.starter} ${thresholdBelow[role.sense]} ${role.threshold}`,
    moveUp: (name: string) => `Faire entrer ${name} plus tôt`,
    moveDown: (name: string) => `Faire entrer ${name} plus tard`,
    toReserve: (name: string) => `Renvoyer ${name} en réserve`,
    toReserveShort: "Réserve",
    reserve: (count: number) => `Ma réserve, ${count}`,
    reserveHint: "Ne jouent pas cette compétition",
    reserveEmpty: "Personne en réserve : toute ton équipe joue.",
    toBench: "Au banc",
    toBenchLabel: (name: string) => `Mettre ${name} sur le banc`,
    benchFull: "Banc complet",
    benchFullHint:
      "Banc complet : touche « Échanger » pour faire entrer un réserviste à la place d'un remplaçant.",
    swap: "Échanger",
    swapLabel: (name: string) => `Échanger ${name} contre un remplaçant`,
    swapTitle: (name: string) => `Faire entrer ${name}`,
    swapSubtitle: (discipline: string) =>
      `${discipline}, il ou elle prend la place d'un remplaçant, qui part en réserve.`,
    swapWho: "Qui sort du banc ?",
    swapSameFamily: "même famille",
    swapPlannedFor: (name: string) => `remplaçant prévu de ${name}`,
    swapChosen: "Choisie",
    swapNote: (name: string) =>
      `${name} prend la place et le rang de la personne qui sort. Si celle-ci était le remplaçant prévu d'un titulaire, ce remplacement est retiré.`,
    swapConfirm: (name: string) => `Échanger avec ${name}`,
    swapClose: "Fermer",
    moreActions: (name: string) => `Actions pour ${name}`,
    menuUp: "Monter",
    menuDown: "Descendre",
    menuRemove: "Retirer du banc",
    summary: (starters: number, substitutes: number, tactical: number) =>
      `${starters} ${starters > 1 ? "titulaires" : "titulaire"}, ${substitutes} ${substitutes > 1 ? "remplaçants" : "remplaçant"}, ${tactical} ${tactical > 1 ? "remplacements tactiques" : "remplacement tactique"}`,
    starterTitle: (family: string) => `Titulaire, ${family}`,
    records: (pb: string | null, sb: string | null) =>
      [pb && `PB ${pb}`, sb && `SB ${sb}`].filter(Boolean).join(", "),
    discipline: "Discipline qui compte",
    onlyDiscipline: (discipline: string) =>
      /^\d/.test(discipline)
        ? `Seul le ${discipline} comptera.`
        : `Seule l'épreuve ${discipline} comptera.`,
    substitute: (family: string) => `Son remplaçant (${family})`,
    noSubstitute: "Aucun remplaçant désigné",
    noSubstituteHint: "S'il ne participe pas, le 1er du banc de sa famille entre",
    noCandidate: "Aucun autre athlète de sa famille n'est engagé.",
    candidateOnBench: (rank: number) => `Remplaçant n° ${rank}`,
    candidateFor: (name: string) => `Prévu pour ${name} : le choisir le lui retire`,
    candidateInReserve: "En réserve : passera sur le banc",
    tactical: "Remplacement tactique",
    optional: "facultatif",
    tacticalToggle: "Remplacement tactique si la performance déçoit",
    tacticalNeedsSubstitute: "Désigne d'abord son remplaçant.",
    tacticalRule: (substitute: string, starter: string, sense: ThresholdSense) =>
      `${substitute} entre si ${starter} ${thresholdVerb[sense]}`,
    threshold: "Seuil",
    thresholdPoints: (points: number) => `≈ ${points} pts au barème`,
    tacticalNote: (substitute: string, sense: ThresholdSense) =>
      sense === "slower"
        ? `Si le remplacement se déclenche, c'est la course de ${substitute} qui compte, même si elle est moins bonne.`
        : `Si le remplacement se déclenche, c'est le concours de ${substitute} qui compte, même s'il est moins bon.`,
    save: "Enregistrer",
    back: "Retour",
    changeStarter: "Changer de titulaire",
    sheetTitle: (place: string) => `Place ${place}`,
    sheetHint: (place: string) => `Seuls les athlètes de la famille ${place} vont sur cette place.`,
    choices: "Athlètes de ton équipe",
    onThisPlace: "Sur cette place",
    elsewhere: (place: string) => `Déjà sur la place ${place} : touche pour l'échanger`,
    remove: "Retirer de cette place",
    noEligible: "Aucun athlète de ton équipe ne peut aller sur cette place.",
    validating: "Validation en cours…",
    toFill: (places: { label: string; count: number }[]) =>
      `À remplir : ${places.map((p) => (p.count > 1 ? `${p.label} ×${p.count}` : p.label)).join(", ")}`,
    full: "Toutes les places sont remplies.",
    fullOfEntered: "Toutes les places que ton équipe peut remplir sont remplies.",
    unfillable: (count: number) =>
      count > 1
        ? `${count} places resteront vides : aucun autre athlète de ton équipe n'est engagé pour elles.`
        : "1 place restera vide : aucun autre athlète de ton équipe n'est engagé pour elle.",
    nobodyEntered: "Aucun de tes athlètes n'est inscrit à cette compétition pour l'instant.",
    validate: "Valider mon alignement",
    validated: "Alignement validé, modifiable jusqu'au verrouillage.",
    locked: "Verrouillé : la compétition a commencé.",
    notOver: "Le mercato n'est pas fini : tu aligneras ton équipe une fois qu'il sera clos.",
    noTeam: "Ton équipe n'a aucun athlète : rien à aligner.",
  },
  managerPoints: {
    title: "Mes points",
    link: "Mes points",
    summary: "Mon score de la compétition",
    total: "Total de la compétition",
    points: pts,
    hungarian: (divisor: number) => `Tables ÷ ${divisor}`,
    bonus: "Bonus",
    explain: (divisor: number) =>
      `Chaque marque est convertie par les tables World Athletics, puis divisée par ${divisor} (arrondi en dessous). Les bonus s'ajoutent tout seuls.`,
    starters: "Mes titulaires",
    /** How the points of an athlete were worked out (#1036). */
    calculation: (table: number, divisor: number, points: number) =>
      `${table.toLocaleString("fr-FR")} ÷ ${divisor} = ${points}`,
    cameIn: (starter: string, reason: SubstitutionKind) =>
      `entré·e à la place de ${starter} ${SUBSTITUTION_MARK[reason]}`,
    bench: "Sur le banc",
    replaced: (
      reason: SubstitutionKind,
      status: string | null,
      mark: string | null,
      substitute: string,
    ) =>
      `Remplacé·e par ${substitute} ${SUBSTITUTION_MARK[reason]} : ${
        reason === "tactical"
          ? `${mark ? `${mark}, ` : ""}moins bien que son seuil.`
          : `${forfeitWhy(status)}.`
      }`,
    unused: "Remplaçant·e pas entré·e",
    athletePoints: pts,
    performance: (a: { discipline: string | null; mark: string | null; status: string | null }) =>
      a.status === null
        ? "Pas de performance saisie"
        : a.status === "ok"
          ? `${a.discipline}, ${a.mark}`
          : `${a.discipline}, ${statusWord(a.status)}`,
    bonusTag: (
      bonus:
        | "first"
        | "second"
        | "third"
        | "personal_best"
        | "season_best"
        | "national_record"
        | "area_record"
        | "world_record",
      points: number,
    ) =>
      `${
        {
          first: "1re",
          second: "2e",
          third: "3e",
          personal_best: "Record perso",
          season_best: "Meilleure perf. de la saison",
          national_record: "Record national",
          area_record: "Record continental",
          world_record: "Record du monde",
        }[bonus]
      } +${points}`,
    notYet: "Les points de cette compétition ne sont pas encore calculés.",
    noLineup: "Pas d'alignement validé avant le verrouillage : 0 point pour cette compétition.",
    carriedFrom: (competition: string) =>
      `Alignement repris de ${competition} : tu n'avais pas aligné avant le verrouillage.`,
    benchEmpty: "Personne sur le banc pour cette compétition.",
    lineupLink: "Mon alignement",
  },
  managerChampionship: {
    matchdayLink: "La journée",
    standingsLink: "Classement",
    matchdays: "Journées du championnat",
    matchdayTab: (round: number) => `J${round}`,
    /** The name of a matchday tile: its number, then how the player's head-to-head ended. */
    matchdayTile: (round: number, mine: "win" | "draw" | "loss" | null) =>
      mine === null
        ? `J${round}`
        : `J${round}, ${{ win: "victoire", draw: "nul", loss: "défaite" }[mine]}`,
    upcomingTag: "à venir",
    bonusTag: "bonus",
    /** « Journée 4, Meeting de Lisbonne. Terminée. » */
    matchdayLine: (round: number, competition: string | null, state: string) =>
      `Journée ${round}, ${competition ?? "sans compétition"}. ${state}.`,
    you: "Toi",
    myResult: { win: "Victoire", draw: "Nul", loss: "Défaite" } as Record<
      "win" | "draw" | "loss",
      string
    >,
    otherDuels: "Les autres duels",
    draw: "nul",
    openDuel: "Voir le duel",
    matchdayTitle: (round: number) => `Journée ${round}`,
    noCompetition: "Sans compétition",
    leg: { first: "Aller", return: "Retour" } as Record<"first" | "return", string>,
    state: {
      played: "Terminée",
      upcoming: "À venir",
      bonus: "Journée bonus",
      not_played: "Non jouée",
    } as Record<"played" | "upcoming" | "bonus" | "not_played", string>,
    duels: "Confrontations",
    vs: "contre",
    duelLabel: (home: string, away: string) => `${home} contre ${away}`,
    myDuel: "Ma confrontation",
    score: (n: number | null) => (n === null ? "–" : `${n}`),
    result: (result: "home" | "away" | "draw" | null) =>
      result === null
        ? "Résultat après le calcul des points Manager"
        : result === "draw"
          ? "Match nul, +1 chacun"
          : result === "home"
            ? "Victoire à domicile, +3"
            : "Victoire à l'extérieur, +3",
    bonusText: (round: number) =>
      `La journée ${round} est une journée bonus : pas de duel, chacun marque ses points pour le classement.`,
    notPlayedText: "Plus de compétition pour cette journée : elle ne se joue pas.",
    standingsTitle: "Classement",
    standingsCaption: "Classement du championnat",
    columns: {
      rank: "Rang",
      player: "Joueur",
      wins: "V",
      draws: "N",
      losses: "D",
      difference: "Diff.",
      points: "Pts",
    },
    columnLabels: {
      wins: "Victoires",
      draws: "Matchs nuls",
      losses: "Défaites",
      difference: "Différence de points Manager",
      points: "Points au championnat",
    },
    difference: (n: number) => (n > 0 ? `+${n}` : `${n}`),
    me: "toi",
    tieRule:
      "Victoire 3 points, nul 1, défaite 0. À égalité : nombre de victoires, puis différence de points Manager (marqués moins encaissés), puis points Manager marqués. Les journées bonus ne comptent pas.",
    notStarted: "Le calendrier sera tiré à la clôture du mercato : tout le monde part de zéro.",
    nextTitle: "Prochaine journée",
    nextRound: (round: number, competition: string | null) =>
      competition ? `Journée ${round}, ${competition}` : `Journée ${round}`,
    versus: "contre",
    noNext: "Plus de confrontation à jouer cette saison.",
    calendarLink: "Voir le calendrier",
    ended: "Saison terminée : le classement est figé.",
    endLink: "Voir la fin de saison",
  },
  managerHome: {
    mySeason: "Ma saison",
    notStarted: "Le calendrier sera tiré à la clôture du mercato.",
    place: "Place",
    rank: (rank: number) => ordinal(rank),
    points: "Points",
    record: (wins: number, draws: number, losses: number) => `${wins} V, ${draws} N, ${losses} D`,
    difference: "Différence",
    nextTitle: (round: number) => `Prochaine confrontation, journée ${round}`,
    nextDuel: (me: string, opponent: string) => `${me} contre ${opponent}`,
    vs: "contre",
    /** The action of the moment, by step of the season. */
    action: {
      league: "Voir ma ligue",
      mercato: "Aller au mercato",
      team: "Voir mon équipe",
      lineup: "Aligner mon équipe",
      points: "Voir la journée",
      duels: "Voir les résultats",
      champion: "Voir la fin de saison",
    } as Record<"league" | "mercato" | "team" | "lineup" | "points" | "duels" | "champion", string>,
    lineupAction: (duration: string) => `Aligner mon équipe, verrouillage dans ${duration}`,
    lastPoints: "Mes derniers points",
    stepsTitle: "Le déroulé de la saison",
    steps: {
      league: { title: "Ligue", text: "Crée ta ligue ou rejoins celle de tes amis." },
      mercato: { title: "Mercato", text: "Recrute tes athlètes aux enchères secrètes." },
      team: { title: "Équipe", text: "Ton équipe est fixée pour toute la saison." },
      lineup: { title: "Alignement", text: "Aligne tes athlètes avant chaque compétition." },
      points: { title: "Points", text: "Tes athlètes marquent des points Manager." },
      duels: { title: "Confrontations", text: "Le plus haut score gagne la journée." },
      champion: { title: "Champion", text: "Le premier du classement est sacré." },
    } as Record<
      "league" | "mercato" | "team" | "lineup" | "points" | "duels" | "champion",
      { title: string; text: string }
    >,
    stepState: { done: "fait", current: "en cours", todo: "à venir" } as Record<
      "done" | "current" | "todo",
      string
    >,
    startTitle: "Créer ou rejoindre une ligue",
    startText:
      "Recrute tes athlètes aux enchères, aligne-les et affronte tes amis toute la saison.",
  },
  /** The head of the « Saison » tab of a Manager league, by stage of the season (#1169). */
  seasonHead: {
    matchday: (round: number, competition: string) => `Journée ${round}, ${competition}`,
    bonusMatchday: (round: number, competition: string) =>
      `Journée ${round}, bonus, ${competition}`,
    date: (startsOn: string) =>
      new Date(`${startsOn}T12:00:00Z`).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }),
    shortDate: (startsOn: string) =>
      new Date(`${startsOn}T12:00:00Z`).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    you: "Toi",
    vs: "contre",
    duelLabel: (opponent: string, home: boolean) =>
      `Toi contre ${opponent}, ${home ? "à domicile" : "à l'extérieur"}`,
    venue: (home: boolean) => (home ? "Domicile" : "Extérieur"),
    bonusText:
      "Pas d'adversaire ce week-end. Tes points Manager comptent quand même pour le départage du classement.",
    lineup: {
      validated: "Alignement validé",
      todo: "Alignement à faire",
      carried: (round: number) => `Repris de J${round} si tu ne fais rien`,
    },
    lineupDo: "Faire mon alignement",
    lineupEdit: "Modifier mon alignement",
    outcome: { win: "Victoire", draw: "Nul", loss: "Défaite" } as Record<
      "win" | "draw" | "loss",
      string
    >,
    outcomeLetter: { win: "V", draw: "N", loss: "D" } as Record<"win" | "draw" | "loss", string>,
    score: (mine: number, theirs: number) => `${mine} – ${theirs}`,
    previousLabel: (
      round: number,
      outcome: "win" | "draw" | "loss",
      opponent: string,
      mine: number,
      theirs: number,
    ) =>
      `Journée ${round} : ${{ win: "victoire", draw: "nul", loss: "défaite" }[outcome]} contre ${opponent}, ${mine} à ${theirs}`,
    previousRound: (round: number) => `J${round}`,
    afterTitle: (round: number, competition: string | null) =>
      competition ? `Journée ${round}, ${competition}` : `Journée ${round}`,
    rout: "Raclée",
    championshipPoints: (n: number) => `${gain(n)} au classement`,
    move: (move: number) => (move > 0 ? `▲ ${move}` : `▼ ${-move}`),
    moveLabel: (move: number) =>
      move > 0
        ? `${move} ${move === 1 ? "place gagnée" : "places gagnées"}`
        : `${-move} ${move === -1 ? "place perdue" : "places perdues"}`,
    top: "Top",
    flop: "Flop",
    athletePoints: (n: number) => gain(n),
    pointsUnit: (n: number) => ptsUnit(n),
    toDuel: "Voir la confrontation",
    nextTitle: "Journée suivante",
    standingsTitle: "Classement",
    seeAll: "Tout voir",
    gap: {
      lead: (n: number, other: string) => `${points(n)} d'avance sur ${other}`,
      behind: (n: number, other: string) => `${points(n)} de retard sur ${other}`,
      tie: (other: string, by: "wins" | "difference" | "scored" | null) =>
        by === null
          ? `À égalité parfaite avec ${other}`
          : `À égalité avec ${other} : départagés par ${{ wins: "les victoires", difference: "la différence de points Manager", scored: "les points Manager" }[by]}`,
    },
    teamTitle: "Mon équipe en bref",
    teamSize: (n: number) => athletesCount(n),
    enteredIn: (competition: string) => `Engagés à ${competition}`,
    entered: (entered: number, athletes: number) => `${entered} sur ${athletes}`,
    nobodyEntered: {
      sprint: (competition: string) => `Aucun sprinteur engagé à ${competition}`,
      distance: (competition: string) =>
        `Aucun coureur de demi-fond ou de fond engagé à ${competition}`,
      field: (competition: string) => `Aucun sauteur ni lanceur engagé à ${competition}`,
      jumps: (competition: string) => `Aucun sauteur engagé à ${competition}`,
      throws: (competition: string) => `Aucun lanceur engagé à ${competition}`,
    } as Record<ManagerFamily, (competition: string) => string>,
    calendarTitle: "Calendrier",
    calendarRound: (round: number) => `J${round}`,
    calendarAgainst: (opponent: string, home: boolean) =>
      `${home ? "Domicile" : "Extérieur"} contre ${opponent}`,
    calendarState: {
      played: "Jouée",
      next: "Prochaine",
      upcoming: "",
      not_played: "Non jouée",
    } as Record<"played" | "next" | "upcoming" | "not_played", string>,
    bonusTag: "Bonus",
    noCompetition: "Sans compétition",
    mercatoTitle: "Bilan du mercato",
    biggest: "Plus gros achat",
    biggestValue: (name: string, paid: number) => `${name}, ${credits(paid)}`,
    noBuy: "Aucun",
    spent: "Budget dépensé",
    spentValue: (spent: number, budget: number) => `${spent} sur ${credits(budget)}`,
    /** « En direct » (#1170). */
    liveBadge: "En direct",
    liveScoreLabel: (mine: number, opponent: string, theirs: number) =>
      `Toi ${mine}, ${opponent} ${theirs}`,
    liveProgress: (done: number, total: number) =>
      done <= 1
        ? `${done} épreuve sur ${total} a ses résultats`
        : `${done} épreuves sur ${total} ont leurs résultats`,
    updatedAt: (iso: string) =>
      `mis à jour à ${new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}`,
    refresh: "Actualiser",
    refreshing: "Actualisation en cours…",
    startersTitle: "Mes titulaires",
    upcoming: (startsAt: string | null) =>
      startsAt
        ? `à venir, ${new Date(startsAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}`
        : "à venir",
    athletePlace: (place: number) => ordinal(place),
    athleteStatus: (status: string) => statusWord(status),
    enteredTag: "entré",
    replaces: (starter: string) => `remplace ${starter}`,
    noStarter: "Aucun titulaire aligné sur cette journée.",
    matchSheet: "Voir la feuille de match",
    /** « Fin de saison » on the league page (#1170). */
    endRecord: (wins: number, draws: number, losses: number, points: number) =>
      `${wins} V, ${draws} N, ${losses} D, ${pts(points)}`,
    seeSeasonEnd: "Voir la fin de saison",
    yourSeason: "Ta saison",
    managerPoints: "Points Manager",
    managerPointsValue: (n: number) => pts(n),
    biggestWin: "Plus grosse victoire",
    biggestWinValue: (mine: number, theirs: number, opponent: string, round: number) =>
      `${mine} – ${theirs} contre ${opponent} (J${round})`,
    noWin: "Aucune victoire",
    bestBuy: "Meilleur achat",
    bestBuyValue: (name: string, points: number, paid: number) =>
      `${name}, ${pts(points)} pour ${credits(paid)}`,
    noBestBuy: "Aucun",
  },
  /** A card of « Mes ligues Manager » (#774). */
  managerLeagueCard: {
    phase: {
      waiting: "En attente des joueurs",
      mercato: (round: number) => `Mercato, tour ${round}`,
      season: (current: number, total: number) => `Saison, journée ${current} sur ${total}`,
      over: "Saison terminée",
    },
    place: (rank: number) => (rank === 1 ? "1re place" : `${rank}e place`),
    roundEnds: (duration: string) => `Fin du tour dans ${duration}`,
    lineupLocks: (duration: string) => `Verrou d'alignement dans ${duration}`,
    cue: { mercato: "Enchères à faire", lineup: "Alignement à valider" } as Record<
      "mercato" | "lineup",
      string
    >,
  },
  managerDuel: {
    title: "Confrontation",
    subtitle: (round: number) => `Journée ${round}`,
    open: "Voir la confrontation",
    openLabel: (home: string, away: string) => `Voir la confrontation ${home} contre ${away}`,
    summary: "Résultat de la confrontation",
    leg: { first: "Aller", return: "Retour" } as Record<"first" | "return", string>,
    venue: (home: boolean) => (home ? "Domicile" : "Extérieur"),
    outcome: (outcome: "win" | "draw" | "loss", points: number) =>
      `${{ win: "Victoire", draw: "Match nul", loss: "Défaite" }[outcome]} +${points}`,
    secret:
      "Les alignements restent secrets jusqu'au verrouillage de la compétition : reviens au premier départ.",
    stadium: "Le stade de la confrontation",
    sideOf: (pseudo: string) => `Alignement de ${pseudo}`,
    noLineup: (pseudo: string) => `${pseudo} n'a pas validé d'alignement : 0 point.`,
    stadiumOf: (pseudo: string) => `Stade de ${pseudo}`,
    myStadium: "Mon stade",
    scoreLine: (top: string, bottom: string) => `${top} - ${bottom}`,
    toCome: "à venir",
    won: "gagné",
    wonLabel: "duel gagné à cette place",
    legend: (divisor: number) =>
      `Tables ÷ ${divisor} + bonus. Une plaque dorée marque le duel gagné à cette place.`,
    /** The tag of the result in the header (#1036). */
    result: { win: "Victoire", draw: "Nul", loss: "Défaite" } as Record<
      "win" | "draw" | "loss",
      string
    >,
    scores: "Scores de la confrontation",
    /** On the card of a substitute who counted for the place (#1036). */
    replacedMark: SUBSTITUTION_MARK,
    replacedLabel: (starter: string) => `entré·e à la place de ${starter}`,
    places: "Place par place",
    placeMine: (name: string, points: number) => `${name} : ${pts(points)}`,
    placeTheirs: (pseudo: string, points: number) => `${pseudo} : ${pts(points)}`,
    /** The mark of the place, or why there is none. */
    mark: (mark: string | null, status: string | null) =>
      mark ?? (status && status !== "ok" ? statusWord(status) : "Pas de marque"),
    emptyPlace: "Place vide",
    bonusTag: (bonus: keyof typeof BONUS_TAGS, points: number) => `${BONUS_TAGS[bonus]} +${points}`,
    /** Under a place where a substitute counted, or where nobody could replace the starter. */
    tacticalNote: (
      starter: string,
      mark: string | null,
      threshold: { mark: string; unit: "time" | "distance" | "points" } | null,
      substitute: string,
      change: number | null,
    ) =>
      `Remplacement tactique : ${starter}${
        mark && threshold
          ? threshold.unit === "time"
            ? ` a couru ${mark}, plus lent que ${threshold.mark}.`
            : ` a fait ${mark}, moins bien que ${threshold.mark}.`
          : " a fait moins bien que son seuil."
      } ${substitute} est entré·e${change === null ? "" : ` (${gain(change)})`}.`,
    forfeitNote: (
      starter: string,
      status: string | null,
      substitute: string,
      designated: boolean,
    ) =>
      `R ${starter} ${forfeitWhy(status)}. ${substitute}, ${designated ? "son remplaçant" : "premier remplaçant de sa famille sur le banc"}, est entré·e.`,
    nobodyNote: (starter: string, status: string | null) =>
      `R ${starter} ${forfeitWhy(status)}. Personne pour le remplacer : 0 point.`,
    day: (round: number, live: boolean) => `Journée ${round}, ${live ? "en direct" : "terminée"}`,
    eventsToCome: (n: number) => (n <= 1 ? `${n} épreuve à venir` : `${n} épreuves à venir`),
  },
  managerSeasonEnd: {
    title: "Fin de saison",
    notOver:
      "La saison continue : elle se termine après la dernière journée du calendrier, journées bonus comprises. Le champion et le palmarès viendront alors.",
    champion: "Tu es champion",
    place: (rank: number, players: number) => `Tu finis ${ordinal(rank)} sur ${players}`,
    championOf: (pseudo: string) => `Champion : ${pseudo}`,
    /** The title given to someone else by a corrected result (#3012); `mine`: what the player got. */
    titleChange: (mine: "won" | "lost" | null, champion: string, former: string | null) =>
      mine === "won"
        ? `Résultat corrigé : le titre te revient${former ? `, tu passes devant ${former}` : ""}.`
        : mine === "lost"
          ? `Résultat corrigé : ${champion} passe devant toi et prend le titre.`
          : `Résultat corrigé : ${champion} prend le titre${former ? ` à la place de ${former}` : ""}.`,
    season: (league: string, year: number) => `${league}, saison ${year}`,
    summary: (champion: boolean, wins: number, played: number) =>
      champion
        ? `${wins} ${wins <= 1 ? "victoire" : "victoires"} en ${played} ${played <= 1 ? "confrontation" : "confrontations"} : le titre est pour toi.`
        : `${wins} ${wins <= 1 ? "victoire" : "victoires"} en ${played} ${played <= 1 ? "confrontation" : "confrontations"}. La prochaine saison sera la bonne.`,
    standingsTitle: "Classement final",
    standingsCaption: "Classement final du championnat",
    championBadge: "Champion",
    podiumScore: (n: number) => pts(n),
    cupLabel: "Coupe du champion",
    winsLabel: (n: number) => (n <= 1 ? "victoire" : "victoires"),
    drawsLabel: (n: number) => (n <= 1 ? "nul" : "nuls"),
    lossesLabel: (n: number) => (n <= 1 ? "défaite" : "défaites"),
    mySeason: "Ma saison",
    managerPoints: "Points Manager marqués",
    bestAthlete: "Meilleur athlète",
    bestAthleteValue: (name: string, points: number) => `${name}, ${pts(points)}`,
    noBestAthlete: "Aucun athlète aligné",
    rival: (pseudo: string) => `Face à ${pseudo}`,
    rivalValue: (wins: number, draws: number, losses: number) =>
      `${wins} V, ${draws} N, ${losses} D`,
    nextSeason:
      "Nouvelle saison = nouvelle ligue et nouveau mercato. Ton palmarès reste dans ton profil.",
    honoursTitle: "Palmarès Manager",
    honourPlace: (champion: boolean, rank: number, players: number) =>
      champion ? "Champion" : `${ordinal(rank)} sur ${players}`,
  },
  /** Before a result is sent (#3012): the finished seasons it may change. */
  finishedSeasons: {
    title: (n: number) => (n <= 1 ? "1 saison Manager finie" : `${n} saisons Manager finies`),
    warning: (n: number) =>
      n <= 1
        ? "Elle compte cette compétition. Un résultat corrigé refait son palmarès : si le champion change, l'ancien et le nouveau sont prévenus."
        : "Elles comptent cette compétition. Un résultat corrigé refait leur palmarès : si un champion change, l'ancien et le nouveau sont prévenus.",
  },
  /** The competition picker of a league, Manager or predictions (#663). */
  seasonPicker: {
    quickTitle: "Sélections rapides",
    quick: {
      season: "Toute la saison",
      indoor: "Saison en salle",
      majors: "Grands championnats",
    },
    /** A quick selection and its count: « Diamond League, 15 ». */
    quickLabel: (label: string, count: number) => `${label}, ${count}`,
    /** A level: the known ones, else read from its slug (« continental-tour-gold »). */
    level: (level: string) =>
      ({ championnat: "Championnats", jo: "Jeux olympiques" })[level] ??
      level
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" "),
    searchLabel: "Rechercher une compétition",
    searchPlaceholder: "Nom ou ville",
    scopeLabel: "Portée",
    scope: { all: "Toutes", international: "Internationales", france: "France" },
    venueLabel: "Lieu",
    venue: { all: "Tous", indoor: "Salle", outdoor: "Plein air" },
    levelLabel: "Niveau",
    levelAll: "Tous les niveaux",
    onlyChosen: "Voir seulement mes compétitions cochées",
    checkShown: "Tout cocher",
    uncheckShown: "Tout décocher",
    /** « 12 affichées sur 34 ». */
    shown: (shown: number, total: number) =>
      `${shown} ${shown <= 1 ? "affichée" : "affichées"} sur ${total}`,
    /** « juin 2027 ». */
    month: (month: string) =>
      new Date(`${month}-15T12:00:00Z`).toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
        timeZone: "Europe/Paris",
      }),
    /** « 3 / 5 » beside a month: ticked out of shown. */
    monthCount: (ticked: number, total: number) => `${ticked} / ${total}`,
    monthToggle: (month: string, ticked: number, total: number) =>
      `${month}, ${ticked} ${ticked <= 1 ? "cochée" : "cochées"} sur ${total}`,
    noMatch: "Aucune compétition ne correspond à ces filtres.",
    resetFilters: "Réinitialiser les filtres",
    indoorChip: "Salle",
    franceChip: "France",
    /** The date tile of a row: « 12 » over « déc. », in Paris time. */
    dayTile: (iso: string) => {
      const date = new Date(iso);
      const zone = { timeZone: "Europe/Paris" } as const;
      return {
        day: date.toLocaleDateString("fr-FR", { day: "numeric", ...zone }),
        month: date.toLocaleDateString("fr-FR", { month: "short", ...zone }),
      };
    },
    /** The sticky bar: « 15 compétitions cochées ». */
    chosen: (n: number) => `${n} ${n <= 1 ? "compétition cochée" : "compétitions cochées"}`,
    atLeast: (n: number) => `Il en faut au moins ${n}.`,
    loading: "Chargement des compétitions…",
  },
  /**
   * The season of a ranking (#1963): one picker on « Général », a league and the profile; one way
   * to name a season, « Saison 2026-27 ».
   */
  seasonChoice: {
    name: (season: string) => `Saison ${season}`,
    sheetTitle: "Saison",
    sheetIntro: "Chaque saison a son classement.",
    leagueNote: "Les points d'une saison viennent des compétitions qui s'y jouent.",
    state: { current: "En cours", over: "Terminée", coming: "À venir" },
    all: "Toutes les saisons",
    allState: "Cumul, sans remise à zéro",
    /** The end of a sentence: « …, saison 2026-27 » or « …, toutes les saisons ». */
    scope: (season: string) => `saison ${season}`,
    allScope: "toutes les saisons",
    noPointsTitle: (season: string) => `Aucun point en saison ${season}`,
    noPointsLeague: (season: string) => `Les points de la ligue sont dans la saison ${season}.`,
    noPointsMine: (season: string) => `Tes points sont dans la saison ${season}.`,
    see: (season: string) => `Voir la saison ${season}`,
    /** The sheet of « Général » and the profile: my rank and points in each line. */
    sheetIntroMine: "Ton rang et tes points dans chaque saison, ou le cumul.",
    myRank: (rank: number) => ordinal(rank),
    myPoints: (points: number) => pts(points),
    notPlayed: "Pas joué",
    placesLoading: "Chargement…",
    /** « Général », a season without the player: where their rank is. */
    notPlayedTitle: (season: string) => `Tu n'as pas joué la saison ${season}.`,
    rankElsewhere: (season: string) => `Ton rang est dans la saison ${season} : `,
    rankElsewherePlace: (rank: number, points: number) => `${ordinal(rank)}, ${pts(points)}`,
  },
  leagues: {
    title: "Mes ligues",
    back: "Mes ligues",
    players: playersCount,
    createdByMe: "créée par toi",
    createdBy: (pseudo: string) => `créée par ${pseudo}`,
    noCompetitionTag: "Sans compétition",
    rank: (rank: number) => ordinal(rank),
    rankLabel: (rank: number) => `Ta place : ${ordinal(rank)}`,
    noPointsYet: "Tu n'as pas encore de points",
    emptyTitle: "Joue entre amis",
    emptyText: "Crée une ligue et partage son code, ou rejoins celle d'un ami.",
    create: "Créer une ligue",
    join: "Rejoindre avec un code",
    haveCode: "J'ai un code",
    myLeagues: "Mes ligues",
    aloneTitle: "Tu es seul pour l'instant",
    aloneText: "Une ligue se joue entre amis : envoie-leur le lien, ils arrivent directement ici.",
    inviteFriends: "Inviter mes amis",
    orGiveCode: (code: string) => `Ou donne le code ${code}`,
    linkCopied: "Lien copié : colle-le à tes amis",
    invite: "Inviter",
    tieHelp: "Comment sont départagées les égalités ?",
    createTitle: "Créer une ligue",
    listSubtitle: "Une ligue compte une ou plusieurs compétitions.",
    createSubtitle:
      "Au moins une compétition maintenant, d'autres plus tard : leurs points s'additionnent.",
    createNone:
      "Aucune compétition à venir ou en cours pour l'instant : reviens quand le calendrier sera annoncé.",
    competitionsTitle: "Compétitions de la ligue",
    noCompetition: "Pas encore de compétition : le classement démarre dès que tu en ajoutes une.",
    noCompetitionMember: "Pas encore de compétition : le créateur de la ligue en ajoutera.",
    noComingCompetition:
      "Aucune compétition à venir pour l'instant : tu pourras l'ajouter dès qu'elle sera annoncée.",
    addLabel: "Ajouter une compétition à venir ou en cours",
    addSubmit: "Ajouter",
    adding: "Ajout…",
    added: "Compétition ajoutée au classement de la ligue.",
    nothingToAdd: "Toutes les compétitions à venir ou en cours sont déjà dans la ligue.",
    publicLabel: "Ligue publique",
    publicHint:
      "Tout le monde peut la trouver et la rejoindre sans code, jusqu'à 200 joueurs. Son nom doit rester correct.",
    publicBadge: "Publique",
    privateBadge: "Privée",
    /** The summed-up league card and « Découvrir » (#662). */
    competitionCount: (n: number) => `${n} ${n <= 1 ? "compétition" : "compétitions"}`,
    /** « en mars 2027 » or « de mars à sept. 2027 » (#1616). */
    period: (start: string, end: string) => {
      const month = (ym: string, year: boolean) =>
        new Date(`${ym}-01T12:00:00Z`).toLocaleDateString("fr-FR", {
          month: "short",
          ...(year ? { year: "numeric" } : {}),
          timeZone: "UTC",
        });
      if (start === end) return `en ${month(end, true)}`;
      return `de ${month(start, start.slice(0, 4) !== end.slice(0, 4))} à ${month(end, true)}`;
    },
    outOf: (n: number) => `sur ${n}`,
    nextCompetition: (name: string, startsOn: string) =>
      `Prochaine : ${name}, ${new Date(`${startsOn}T12:00:00Z`).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })}`,
    liveCompetition: (name: string) => `En cours : ${name}`,
    listTabs: { mine: "Mes ligues", discover: "Découvrir" },
    /** The tiles of a league card and its « Pas encore classé » (#1616). */
    myPointsTile: "mes points",
    pointsText: pts,
    playersTile: "joueurs",
    eventsPlayedTile: "épreuves jouées",
    notRanked: "Pas encore classé",
    /** The line under a league card: « En cours » in bold, then the competition. */
    liveLabel: "En cours",
    playersWord: (n: number) => (n <= 1 ? "joueur" : "joueurs"),
    /** The families of a public league, under its name: « Sprint, Haies ». */
    familiesList: (names: string[]) => names.join(", "),
    listTabsLabel: "Mes ligues ou découvrir",
    searchLabel: "Chercher une ligue publique",
    searchPlaceholder: "Nom de la ligue",
    familyFilterLabel: "Famille d'épreuves",
    allFamilies: "Toutes",
    sortLabel: "Trier par",
    sorts: { places: "Places restantes", players: "Plus de joueurs", recent: "Plus récentes" },
    noMatch: "Aucune ligue publique ne correspond. Essaie un autre nom ou une autre famille.",
    fillLabel: (n: number, max: number) => `${n} places prises sur ${max}`,
    loadingLeagues: "Chargement des ligues…",
    publicTitle: "Autres ligues publiques",
    /** When no public league is left to join, from the player's own public leagues (#496). */
    publicNotice: {
      empty: "Pas encore de ligue publique à rejoindre. Crée la première !",
      no_other: "Pas d'autre ligue publique à rejoindre pour l'instant.",
      only_mine: "Tu possèdes déjà la seule ligue publique.",
    },
    publicJoin: "Rejoindre",
    publicJoinLabel: (name: string) => `Rejoindre la ligue publique ${name}`,
    publicJoining: "…",
    publicPlaces: (n: number, max: number) => `${n}/${max} joueurs`,
    /** A public league already under way in « Découvrir » (#1202). */
    started: "Déjà lancée",
    eventsPlayed: (n: number) => `${eventsCount(n)} ${n <= 1 ? "jouée" : "jouées"}`,
    countsFromNext:
      "Tu comptes à partir de la prochaine épreuve : celles déjà jouées ne comptent pas pour toi.",
    /** « 2 épreuves jouées sur 14 » (#1256): the events of the league's families only. */
    eventsPlayedOf: (played: number, total: number) =>
      `${eventsCount(played)} ${played <= 1 ? "jouée" : "jouées"} sur ${total}`,
    /** An instant in Paris time: « sam. 5 déc., 20:00 ». */
    shortWhen: (iso: string) =>
      new Date(iso).toLocaleString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Paris",
      }),
    countsFromNextEvent: (event: string, when: string) =>
      `Tu comptes à partir de la prochaine épreuve : ${event}, ${when}`,
    /** « 7 / 50 membres présents, 2 épreuves jouées sur 14 » on a card of « Mes ligues ». */
    presentOf: (n: number, capacity: number) => `${n} / ${capacity} membres présents`,
    /** After joining a league under way (#1256). */
    welcomeTitle: "Bienvenue dans la ligue !",
    welcomeText: (rank: number, event: string, before: string) =>
      `Tu es ${ordinal(rank)} avec 0 pt pour l'instant. Fais ton prono sur ${event} avant ${before} pour grimper.`,
    welcomeTextNoEvent: (rank: number) => `Tu es ${ordinal(rank)} avec 0 pt pour l'instant.`,
    welcomePredict: "Faire mon prono",
    officialBadge: "Officielle",
    /** Beside it, on the card at the top of « Découvrir » (#1327). */
    pinnedBadge: "Épinglée",
    officialPitch:
      "Animée par l'équipe du podcast. Ouverte à tous, même en cours de saison : tes points comptent dès ton arrivée.",
    officialMembers: (n: number) => (n <= 1 ? "membre" : "membres"),
    officialJoin: (name: string) => `Rejoindre la ligue officielle : ${name}`,
    report: "Signaler",
    reportLabel: (name: string) => `Signaler la ligue ${name} à l'admin`,
    reporting: "…",
    reported: "Signalée à l'admin. Merci !",
    how: "Le classement de la ligue additionne les points de ses compétitions, sur les épreuves qui se verrouillent après leur entrée dans la ligue. Tu inviteras tes amis avec un code juste après.",
    nameLabel: "Nom de la ligue",
    nameHint: "2 à 40 caractères. Emoji bienvenus.",
    createSubmit: "Créer la ligue",
    creating: "Création…",
    joinTitle: "Rejoindre",
    joinSubtitle: "Avec le code donné par un ami",
    codeLabel: "Code d'invitation",
    codeHint: "6 caractères, majuscules ou minuscules.",
    codePlaceholder: "K7P4QX",
    noCode: "pas de code ?",
    discoverTitle: "Découvrir les ligues publiques",
    discoverText: "Entre sans code, tant qu'il reste des places.",
    joinSubmit: "Rejoindre la ligue",
    joining: "Connexion à la ligue…",
    /** #2043: the typed code leads to the league's jokers first. */
    codeNext: "Continuer",
    codeChecking: "Vérification du code…",
    /** The screen after the creation (#1617). */
    created: "Ligue créée",
    createdText: "Ta ligue est prête. Invite tes amis avec ce code :",
    createdTextPublic: "Ta ligue est prête. Invite tes amis avec son lien :",
    createdPrivateNote:
      "Ligue privée : seuls ceux qui ont le code entrent. Tu peux changer le code à tout moment depuis la ligue.",
    createdPublicNote:
      "Ligue publique : tout le monde la trouve dans « Découvrir » et la rejoint sans code, jusqu'à 200 joueurs.",
    seeLeague: "Voir ma ligue",
    codeCaption: "Code d'invitation",
    codeNote: "Sans 0, O, 1, I ni L : facile à dicter.",
    share: "Partager le lien",
    copy: "Copier le code",
    copied: "Copié",
    shareText: (name: string) => `Rejoins ma ligue « ${name} » sur French Track Prono`,
    linkNote: "Le lien ouvre la ligue directement après connexion.",
    publicLinkNote:
      "Cette ligue est publique : elle se trouve aussi dans « Découvrir ». Partage le lien pour y inviter tes amis.",
    tabs: { ranking: "Classement", members: "Membres", feed: "Fil" },
    /** The league page redone (#1447): header, three tiles, three tabs. */
    page: {
      overline: (isPublic: boolean, players: number, createdBy: string | null = null) =>
        [isPublic ? "Ligue publique" : "Ligue privée", playersCount(players), createdBy]
          .filter(Boolean)
          .join(", "),
      tilesLabel: "Ma ligue en chiffres",
      place: "Ta place",
      placeNone: "–",
      placeLabel: (rank: number | null, total: number) =>
        rank === null ? "Pas encore classé" : `${ordinal(rank)} sur ${total}`,
      points: "Points",
      pointsLabel: (n: number) => points(n),
      toPlay: "À jouer",
      toPlayLabel: (n: number) =>
        n === 0
          ? "Aucun podium à faire : ouvrir Pronos"
          : `${n} ${n === 1 ? "podium" : "podiums"} à faire : ouvrir Pronos`,
      tabsLabel: (league: string) => `Onglets de ${league}`,
      tabs: { classement: "Classement", pronos: "Pronos", jokers: "Jokers" },
      tabBadge: (n: number) => `, ${n} ${n === 1 ? "podium" : "podiums"} à faire`,
      moreLabel: "Plus sur la ligue",
      more: {
        feed: "Le vestiaire",
        members: (n: number) => `Membres (${n})`,
        invite: "Inviter",
      },
      backToRanking: "Retour au classement",
      legendLabel: "Légende",
      perfect: "podium parfait",
      winner: "vainqueur trouvé",
      perfectLabel: (n: number) => (n === 1 ? "1 podium parfait" : `${n} podiums parfaits`),
    },
    /** The « Pronos » tab (#1447). */
    pronos: {
      competition: "Compétition",
      change: "Changer",
      changeLabel: (name: string) => `Compétition : ${name}. Changer`,
      now: "Tout ce qui se joue maintenant",
      nowSub: (n: number) =>
        n === 0 ? "Toutes les compétitions en cours" : `${eventsCount(n)} à pronostiquer`,
      sheetTitle: "Choisir une compétition",
      search: "Chercher une compétition",
      searchEmpty: "Aucune compétition ne correspond.",
      groups: { current: "En cours", coming: "À venir", finished: "Terminées" },
      competitionSub: (dates: string, finals: number, toDo: number, won: number | null) =>
        [
          dates,
          toDo > 0
            ? `${toDo} ${toDo === 1 ? "podium" : "podiums"} à faire`
            : `${finals} ${finals <= 1 ? "finale" : "finales"}`,
          won === null ? null : `${gain(won)} gagnés`,
        ]
          .filter(Boolean)
          .join(", "),
      toPredict: "À pronostiquer",
      toPredictEmpty: "Rien à pronostiquer ici pour l'instant.",
      seeMore: (n: number) => (n === 1 ? "Voir l'autre finale" : `Voir les ${n} autres finales`),
      live: "En cours, pronos fermés",
      myPodium: (names: string) => `Ton podium : ${names}`,
      noPodium: "Ton podium : pas de prono",
      other: "autre athlète",
      finished: (n: number) => `Terminées (${n})`,
      winner: (name: string) => `Vainqueur : ${name}`,
      gain: (n: number) => gain(n),
      gainLabel: (n: number) => `${points(n)} gagnés dans la ligue`,
      empty: "Aucune finale dans cette compétition.",
    },
    /** The « Jokers » tab (#1447). */
    jokersTab: {
      intro: (n: number) =>
        n === 0
          ? "Tous tes jokers sont joués. Touche une carte pour relire sa règle."
          : `${n} ${n === 1 ? "joker" : "jokers"} à jouer, un seul par épreuve. Touche une carte pour lire la règle.`,
      where: "Il se pose depuis la carte d'une épreuve, au moment du prono.",
      gridLabel: "Les jokers de la ligue",
      none: "Aucun joker dans cette ligue.",
    },
    /** The feed of a league (#671): the app tells the moments, nobody writes in it. */
    feed: {
      title: "Le vestiaire",
      empty:
        "Rien encore. Le fil raconte les podiums parfaits, les changements de leader et les séries dès les premiers résultats.",
      tonight: (competition: string | null) =>
        competition ? `Ce soir, ${competition}` : "Ce soir",
      yesterday: "Hier",
      /** The badges of one day beyond the third fold under this button (#1989). */
      seeBadges: (n: number) => `Voir les ${n} badges`,
      day: (day: string) =>
        new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Europe/Paris",
        }),
      label: {
        perfect_podium: "Podium parfait",
        new_leader: "Nouveau leader",
        duel_result: "Duel",
        mercato_win: "Mercato",
        badge: "Badge",
        streak: "Série",
        trophy: "Trophée",
        member_left: "Départ",
        personal_best: "Record perso",
        express_transfer: "Transfert express",
        sabotage: "Sabotage",
        mirror: "Miroir",
        sabotage_missed: "Sabotage raté",
        jokers_changed: "Jokers",
      },
      /** Where a league joker played (#1262): « 100 m F, Meeting de Paris ». */
      jokerWhere: (event: string | null, competition: string | null) =>
        [event, competition].filter(Boolean).join(", ") || null,
      /** The points of a sabotage (#1262): « Bob 42 pts → 21 pts », the first ones struck. */
      sabotaged: { points: pts, arrow: "→", before: "Points avant le sabotage :" },
      /** The points of a mirror (#1262): « 21 pts de Ana + 5 = 26 pts ». */
      mirrored: (leaderPoints: number, leader: string | null, bonus: number, points: number) =>
        `${pts(leaderPoints)} ${leader ? `de ${leader}` : "du leader"} + ${bonus} = ${pts(points)}`,
      /** The places of a podium, written out (#1751). */
      medals: { gold: "1er", silver: "2e", bronze: "3e" },
      text: {
        perfect_podium: (pseudo: string, event: string | null) =>
          event
            ? `${pseudo} trouve le podium parfait du ${event}.`
            : `${pseudo} trouve un podium parfait.`,
        new_leader: (pseudo: string) => `${pseudo} prend la tête de la ligue.`,
        duel_result: (pseudo: string, other: string | null, scores: [number, number] | null) =>
          scores && scores[0] === scores[1]
            ? `${pseudo} et ${other ?? "son adversaire"} font match nul ${scores[0]} à ${scores[1]}.`
            : `${pseudo} bat ${other ?? "son adversaire"}${scores ? ` ${scores[0]} à ${scores[1]}` : ""}.`,
        mercato_win: (pseudo: string, count: number, round: number | null, spent: number) =>
          `${pseudo} remporte ${athletesCount(count)}${round !== null ? ` au tour ${round}` : " au mercato"}, ${credits(spent)}`,
        badge: (pseudo: string, badge: string | null, level: string | null) =>
          badge
            ? `${pseudo} gagne le badge « ${badge} »${level ? ` ${level}` : ""}.`
            : `${pseudo} gagne un nouveau badge.`,
        streak: (pseudo: string, length: number | null) =>
          `${pseudo} enchaîne ${length ?? 5} pronos qui rapportent d'affilée.`,
        /** A departure (#1202): left of their own accord, or removed by the creator. */
        member_left: (pseudo: string, removed: boolean) =>
          `${pseudo} ${removed ? "ne fait plus partie de la ligue" : "a quitté la ligue"} : ses points restent au classement.`,
        /** « Record perso » (#1250): the starter beat their record, the card counted. */
        personal_best: (pseudo: string, athlete: string | null) =>
          `${athlete ?? "Un titulaire"} bat son record perso et rapporte plus de points à ${pseudo}.`,
        /** « Transfert express » (#1249): the athlete signed, and the one let go. */
        express_transfer: (pseudo: string, athlete: string | null, released: string | null) =>
          `${athlete ?? "Un athlète"} signe chez ${pseudo} en Transfert express${released ? ` à la place de ${released}` : ""}.`,
        /** The league jokers (#1262): the event and the competition follow, when known. */
        sabotage: (pseudo: string, target: string | null, where: string | null) =>
          `${pseudo} a saboté ${target ?? "un membre"}${where ? `, ${where}` : ""}`,
        mirror: (pseudo: string, where: string | null) =>
          `${pseudo} a joué le Miroir${where ? `, ${where}` : ""}`,
        /** The creator changed the jokers before the first lock (#2043): the names of the cards. */
        jokers_changed: (pseudo: string, added: string[], removed: string[]) =>
          [
            `${pseudo} a changé les jokers de la ligue.`,
            added.length > 0 ? `Arrivent : ${added.join(", ")}.` : "",
            removed.length > 0
              ? `Partent : ${removed.join(", ")} (retirés des podiums où ils étaient posés).`
              : "",
          ]
            .filter(Boolean)
            .join(" "),
        /** Told to its author only. */
        sabotage_missed: (target: string | null) =>
          `Sabotage raté — ${target ?? "ta cible"} était déjà visé. Ta bombe revient dans ta main pour une prochaine épreuve.`,
        /**
         * A trophy (#1134): the final podium, medals after the pseudos, then the winner's
         * statuette (« Guépard d'or »); a Chrono figé or a Record de ligue with its points.
         */
        trophy: (
          pseudo: string,
          kind: "league" | "manager" | "chrono" | "record",
          statuette: string,
          score: number | null,
          podium: string | null,
        ) =>
          kind === "chrono"
            ? `Chrono figé pour ${pseudo}${score !== null ? ` : ${points(score)} en une soirée` : ""}, la meilleure de la saison.`
            : kind === "record"
              ? `Record de ligue battu par ${pseudo}${score !== null ? ` : ${points(score)} sur une compétition` : ""}.`
              : `${podium ? `Podium final : ${podium}. ` : ""}${pseudo} décroche le ${statuette}. Rendez-vous la saison prochaine pour la revanche.`,
        /** The podium of the season made again (#1316): nobody is named. */
        podium_updated:
          "Podium mis à jour : le classement de la saison a été revu. Les nouveaux du podium reçoivent leur trophée.",
      },
      /** The athletes of a mercato round, folded under its card (#979). */
      athletes: "Voir les athlètes",
      credits,
      /** The feed shows its latest cards, then more on demand (#979). */
      more: "Voir plus",
      reactions: {
        group: "Réagir à ce moment",
        pending: "Envoi en cours…",
        message: "Message",
        messageLabel: "Envoyer un message sous ce moment",
        sheetTitle: "Envoyer un message",
        sheetHint: "Il s'affiche sous le moment avec ton pseudo. Un nouveau remplace le précédent.",
        current: "Ton message",
        messages: {
          well_played: "Bien joué !",
          what_flair: "Quel flair !",
          rematch: "Revanche ?",
          bad_luck: "Pas de chance",
          catching_up: "Je te rattrape",
        },
        sent: "Message envoyé.",
        list: "Messages",
        report: "Signaler",
        reportLabel: (pseudo: string) => `Signaler le message de ${pseudo}`,
        reported: "Signalé",
      },
    },
    /** Seasons of a predictions league and its closure (#1201). */
    seasons: {
      points: pts,
      finalPodium: (name: string) => `Podium final ${name}`,
      frozen: "Classement figé : un nouveau calcul ne le change plus.",
      noRanking: "Pas encore d'épreuve jouée cette saison : tout le monde est à 0 pt.",
      finishedMine: (season: string, rank: number) =>
        `La saison ${season} est finie : tu termines ${ordinal(rank)}.`,
      newSeasonTitle: (season: string) => `La saison ${season} commence`,
      newSeasonOwner: "Ajoute une compétition pour lancer la saison suivante.",
      newSeasonMember:
        "La saison suivante n'a pas encore commencé : l'admin doit ajouter une compétition.",
      closedBanner: "Ligue terminée",
      closedMine: (rank: number, total: number) =>
        `Tu termines ${ordinal(rank)} avec ${pts(total)}. La ligue reste consultable, mais plus aucun prono n'y compte.`,
      closedReadOnly: "La ligue reste consultable, mais plus aucun prono n'y compte.",
      closedGroup: (count: number) => `Terminées (${count})`,
      closedMore: "Voir plus",
      close: "Clôturer la ligue",
      closing: "Clôture…",
      closeTitle: (league: string) => `Clôturer ${league} ?`,
      closeConfirm:
        "Le classement sera figé, plus aucun prono possible. Le classement et le fil restent consultables. Tu pourras la rouvrir pendant la saison, ou la relancer la saison suivante.",
      closeSubmit: "Clôturer",
      closeBlocked: "Une épreuve est en cours : tu pourras clôturer une fois les résultats saisis.",
      cancel: "Annuler",
      reopen: "Rouvrir la ligue",
      reopenConfirm:
        "La saison reprend là où elle s'était arrêtée : les points sont gardés. Les trophées donnés à la clôture sont repris et seront redonnés à la prochaine clôture ou en fin de saison.",
      relaunch: (season: string) => `Relancer pour la saison ${season}`,
      relaunchConfirm: (season: string) =>
        `Mêmes membres, même nom, même code d'invitation. Le classement ${season} part de zéro ; celui de la saison précédente reste figé dans les saisons. Ajoute ensuite une compétition.`,
      reopening: "Réouverture…",
      closedDone: "Ligue clôturée. Classement figé, trophées donnés.",
    },
    owner: "Créateur",
    tieRule: "Égalité : podiums parfaits, puis vainqueurs trouvés. Toujours égaux : même place.",
    handOver: "Confier la ligue à un membre",
    handOverTitle: "Confier la ligue",
    handOverSubtitle: "Choisis le nouveau créateur.",
    handOverSubmit: "Confier la ligue",
    handingOver: "Transmission…",
    handOverNote:
      "Ensuite, tu pourras quitter la ligue. Le nouveau créateur gère le code, les compétitions et les membres.",
    handOverNobody:
      "Personne d'autre n'est dans la ligue : tu peux la quitter, elle sera supprimée.",
    leave: "Quitter la ligue",
    leaving: "Départ…",
    /** Leaving keeps the points and the place (#1202). */
    leaveConfirm: (league: string, total: number) =>
      `Quitter ${league} ? Tes ${points(total)} et ta place restent au classement, avec la mention « a quitté la ligue ». Les prochaines épreuves ne comptent plus pour toi. Tu peux revenir plus tard avec le code : les épreuves jouées pendant ton absence ne compteront pas.`,
    stay: "Rester",
    leaveSubmit: "Quitter",
    /** After leaving, on « Mes ligues » (#1202). */
    leftTitle: (league: string) => `Tu as quitté ${league}`,
    leftPlace: (rank: number, total: number) =>
      `Ta place reste au classement : ${ordinal(rank)}, ${pts(total)}`,
    leftNoPlace: "Ta place reste au classement.",
    comeBack: "Revenir dans la ligue",
    comingBack: "Retour…",
    /** The creator removes a member (#1202). */
    remove: "Retirer",
    removeLabel: (pseudo: string) => `Retirer ${pseudo} de la ligue`,
    removeConfirm: (pseudo: string, total: number) =>
      `Retirer ${pseudo} ? Ses ${points(total)} et sa place restent au classement. Une place se libère dans la ligue. Il pourra revenir avec le code.`,
    removeCancel: "Annuler",
    removing: "Retrait…",
    removedDone: (pseudo: string) => `${pseudo} a été retiré. Une place s'est libérée.`,
    memberGone: { left: "a quitté la ligue", removed: "retiré de la ligue" },
    ownerStays: "Tu es le créateur : confie d'abord la ligue à un membre pour pouvoir la quitter.",
    /** To the player who created the official league, in place of the buttons (#2673). */
    officialStays:
      "C'est la ligue officielle : l'équipe de l'app la gère. Tant qu'elle a ce statut, tu ne peux ni retirer un joueur, ni la confier, ni la quitter. Si tu supprimes ton compte, elle passe au membre le plus ancien.",
    /** The creator changes the invite code (#1202). */
    newCode: "Changer le code",
    newCodeNote: "Un nouveau code remplace l'ancien, qui ne marche plus.",
    changingCode: "Nouveau code…",
    codeChanged: "Nouveau code : l'ancien ne marche plus.",
    actions: "Actions",
    playersTitle: "Les joueurs",
    inviteSection: "Inviter",
    membersTitle: (n: number) => `Membres ${n}`,
    inviteTitle: "Rejoindre une ligue",
    inviteSubtitle: "Lien d'invitation",
    invited: (code: string) => `Tu as été invité dans une ligue avec le code ${code}.`,
    inviteNote: "Tu rejoins la ligue en un appui ; tu pourras la quitter quand tu veux.",
    /** The invite page of a league with nothing left to predict (#1202). */
    nothingLeftJoinPublic: "Rejoindre une ligue publique",
    /** Leagues limited to event families (#613). */
    family: {
      sprint: "Sprint",
      hurdles: "Haies",
      middle: "Demi-fond",
      long: "Fond",
      jumps: "Sauts",
      throws: "Lancers",
      combined: "Épreuves combinées",
      relay: "Relais",
    },
    familiesTitle: "Épreuves de la ligue",
    allEvents: "Toutes les épreuves",
    allEventsHint: "Toutes les épreuves des compétitions de la ligue comptent.",
    someFamilies: "Certaines familles",
    someFamiliesHint: "Pour les spécialistes et les clubs : seules ces familles comptent.",
    familiesSummary: (names: string[]) => `Comptent dans la ligue : ${names.join(", ")}`,
    familiesNone: "Choisis au moins une famille pour créer la ligue.",
    familiesNote:
      "Tu pourras ajouter une famille plus tard, jamais en retirer. Les pronos restent les mêmes partout.",
    familiesBadge: (names: string[]) => names.join(", "),
    familiesBadgeLabel: (names: string[]) => `Épreuves qui comptent : ${names.join(", ")}`,
    eventsTitle: "Épreuves de la ligue",
    eventsEmpty: "Pas encore d'épreuve annoncée dans les compétitions de la ligue.",
    summary: {
      toPlay: "à jouer",
      upcoming: "à venir",
      finished: "terminées",
      next: "prochaine finale",
      play: "Jouer",
      posed: "Posé",
      seePronos: "Voir les pronos de la ligue",
      counters: "Finales qui comptent dans la ligue",
      /** The finals of other families: no list, one sentence. */
      outside: (n: number) =>
        n === 1
          ? "Une autre finale de ces compétitions ne compte pas ici. Tu peux quand même la pronostiquer."
          : `Les ${n} autres finales de ces compétitions ne comptent pas ici. Tu peux quand même les pronostiquer.`,
    },
    eventDay: (iso: string) =>
      new Date(iso).toLocaleDateString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "Europe/Paris",
      }),
    /** « mar. 22 déc., 18 h 30 ». */
    eventDayTime: (iso: string) => {
      const d = new Date(iso);
      const day = d.toLocaleDateString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "Europe/Paris",
      });
      const [h = "", m = "00"] = d
        .toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Paris",
        })
        .split(":");
      return `${day}, ${Number(h)} h${m === "00" ? "" : ` ${m}`}`;
    },
    addFamily: "+ Ajouter une famille",
    addFamilyTitle: "Ajouter une famille",
    addFamilySubtitle:
      "Une famille ajoutée ne se retire plus. Seules ses épreuves à venir comptent.",
    alreadyInLeague: "Déjà dans la ligue",
    lockedFamily: (name: string) => `${name}, déjà dans la ligue`,
    chooseFamily: "Famille à ajouter",
    previewTitle: (name: string) => `${name} dans la ligue`,
    previewCounts: "Compte",
    previewNotCounted: "Ne compte pas",
    previewNote:
      "Seules les épreuves pas encore commencées compteront. Une épreuve commencée ou terminée ne donne aucun point dans la ligue.",
    previewEmpty:
      "Aucune épreuve de cette famille dans les compétitions de la ligue pour l'instant.",
    addFamilySubmit: (name: string) => `Ajouter ${name}`,
    addingFamily: "Ajout…",
    noFamilyToAdd: "Toutes les familles comptent déjà dans cette ligue.",
    /** Shown to every member after the creator added a family. */
    familyAdded: (name: string, iso: string) =>
      `${name} compte dans la ligue depuis le ${new Date(iso).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        timeZone: "Europe/Paris",
      })} : seules ses épreuves suivantes rapportent des points.`,
  },
  ranking: {
    title: "Classement",
    viewLabel: "Vue du classement",
    view: { ligue: "Ligues", soir: "Ce soir", general: "Général" },
    scopeLabel: "Choisir le classement",
    chips: {
      createOrJoin: "＋ Créer ou rejoindre",
      all: "Tous",
      clubs: "Clubs",
    },
    /** « Une compétition ▾ », the last chip of « Général », and its sheet (#1435). */
    competitionSheet: {
      chip: (name: string | null) => `${name ?? "Une compétition"}`,
      sheetTitle: (count: number) => `Compétitions de la saison, ${count}`,
      empty: "Pas encore de compétition avec des finales cette saison.",
      /** The sheet searches every season, and names each result's (#2047). */
      search: "Chercher une compétition",
      searchEmpty: "Aucune compétition ne correspond.",
      seasonLine: (season: string) => `Saison ${season}`,
    },
    /** The league selector of the « Ligues » and « Ce soir » views and its sheet (#1385, #1435). */
    leagueSelector: {
      change: "Changer",
      sheetTitle: (count: number) => `Mes ligues, ${count}`,
      line: (members: number, isPublic: boolean) =>
        `${playersCount(members)}, ${isPublic ? "publique" : "Toute la saison"}`,
      place: ordinal,
      createOrJoin: "＋ Créer ou rejoindre une ligue",
      /** « Ce soir » of all players, the last choice of the sheet (#1435). */
      everyone: "Tous les joueurs",
      everyoneLine: "Les finales du soir, tout le site",
    },
    /** The line under the chips: what the ranking below is made of. */
    context: {
      league: (name: string, members: number) => `${name}, ${playersCount(members)}`,
      general: (scope: string, players: number | null) =>
        `Tous les joueurs, ${scope}${players === null ? "" : `, ${players.toLocaleString("fr-FR")} ${players <= 1 ? "joueur" : "joueurs"}`}`,
      noLeague: "Joue contre tes amis",
      clubs: (scope: string) => `Clubs, ${scope}`,
    },
    scope: {
      season: (season: string) => `Toute la saison ${season}`,
      tonight: (competition: string | null, day: string) => {
        const date = new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        });
        return competition
          ? `Points des finales de ce soir, ${competition}, ${date}`
          : `Points des finales de ce soir, ${date}`;
      },
    },
    place: {
      title: "Ta place",
      rank: (rank: number) => ordinal(rank),
      points: pts,
      up: (n: number) => `+${n} ${n === 1 ? "place" : "places"}`,
      down: (n: number) => `-${n} ${n === 1 ? "place" : "places"}`,
      same: "Même place",
      gap: (gap: number, rank: number) =>
        gap === 0 ? `À égalité avec le ${ordinal(rank)}` : `${pts(gap)} du ${ordinal(rank)}`,
      lead: (lead: number) => (lead === 0 ? "À égalité en tête" : `${pts(lead)} d'avance`),
      loading: "Chargement de ta place…",
      error: "Ta place n'est pas disponible pour le moment.",
    },
    /** The race of « Ligues » and « Ce soir » (#1488): lanes on the tartan, the bib moves with the points. */
    race: {
      title: "La course",
      tonightTitle: "Ce soir",
      label: "La course des points",
      tie: "Ex aequo",
      between: (n: number) => `${playersCount(n)} entre le podium et toi`,
      below: (n: number) => `${n} ${n <= 1 ? "joueur plus bas" : "joueurs plus bas"}`,
      seeAll: (n: number) => `Voir les ${n} joueurs`,
      seeLess: "Voir moins de joueurs",
      backToMe: "Revenir autour de moi",
      /** Under the race: who is just ahead of the player, or the lead. */
      ahead: (pseudo: string, gap: number) =>
        gap === 0 ? `${pseudo} est à égalité avec toi.` : `${pseudo} est à ${pts(gap)} devant toi.`,
      lead: "Tu mènes la course.",
      tonightPoints: (points: number) => (points > 0 ? `+${points}` : "0"),
    },
    challenge: "Battez FrenchTrack",
    challengeHint: "Qui bat FrenchTrack le plus souvent ?",
    gap: (hidden: number) => playersCount(hidden),
    /** The pages of a long general ranking (#1854). */
    pages: {
      label: "Pages du classement",
      previous: "Précédents",
      next: "Voir plus",
      range: (from: number, to: number, players: number) =>
        `${from.toLocaleString("fr-FR")}–${to.toLocaleString("fr-FR")} sur ${players.toLocaleString("fr-FR")}`,
    },
    lantern: "Lanterne rouge",
    notRanked: "Tu n'as pas encore de points : fais tes pronos pour entrer au classement.",
    tonightEmpty:
      "Pas encore de points ce soir : ils arrivent dès que les résultats des finales du jour sont saisis.",
    /** A day without finals: « Ce soir » shows the last evening with points (#1132). */
    noFinal: (lastDay: string | null) => {
      if (!lastDay) return "Pas de finale ce soir";
      const date = new Date(`${lastDay}T12:00:00Z`).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
      return `Pas de finale ce soir, dernière soirée : ${date}`;
    },
    notRankedTonight: "Pas de points pour toi ce soir.",
    predict: "Faire mes pronos",
    visitor: "Connecte-toi pour poser tes podiums et entrer au classement.",
    starts: (startsOn: string, days: number) => {
      const day = new Date(`${startsOn}T12:00:00Z`).toLocaleDateString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
      return `Le classement démarre, ${day}, ${days === 1 ? "Demain" : `Dans ${days} jours`}`;
    },
    firstPodiums: "Poser mes premiers podiums",
  },
  admin: {
    band: "Back-office",
    signOut: "Se déconnecter",
    viewSite: "Voir le site",
    title: "Soirées",
    intro:
      "Toutes les compétitions, soirée par soirée. Une pastille par étape : départ, cotes, FrenchTrack, résultat.",
    filters: "Filtrer par état",
    tab: {
      todo: "À traiter",
      upcoming: "À venir",
      done: "Terminées",
    },
    when: { yesterday: "Hier soir", tonight: "Ce soir", tomorrow: "Demain" },
    block: (when: string, competition: string) => `${when} · ${competition}`,
    toEnter: (n: number) => `${n} à saisir`,
    toPrepare: (n: number) => `${n} à préparer`,
    steps: "Étapes",
    /** Under a cancelled event, in place of its steps (#2302). */
    cancelled: (why: string) => `Annulée : ${why}`,
    /** A storm stops the evening (#2383). */
    cancelRest: {
      open: "Annuler le reste de la compétition",
      title: "Annuler le reste",
      subtitle: (competition: string, finals: number) =>
        `${competition}, ${finals} ${finals <= 1 ? "finale" : "finales"}`,
      /** Each after its number, set apart. */
      finals: (n: number) =>
        n <= 1
          ? "finale annulée, 0 point pour tout le monde"
          : "finales annulées, 0 point pour tout le monde",
      unchanged: (n: number) =>
        n <= 1
          ? "finale déjà corrigée ou annulée, rien ne change"
          : "finales déjà corrigées ou annulées, rien ne change",
      submit: (n: number) => (n <= 1 ? "Annuler la finale" : `Annuler les ${n} finales`),
      footnote: "Tu pourras rétablir chaque finale depuis sa page. Noté dans l'Historique.",
      done: (n: number) =>
        n <= 1
          ? "✓ 1 finale annulée. Elle se rétablit depuis sa page."
          : `✓ ${n} finales annulées. Chacune se rétablit depuis sa page.`,
    },
    step: (label: string, state: "done" | "missing" | "later" | "none") =>
      `${label} : ${{ done: "fait", missing: "manquant", later: "pas encore", none: "sans objet" }[state]}`,
    qualify: {
      series: "Qualifiés",
      quarter: "Qualifiés pour les quarts",
      semi: "Qualifiés pour les demies",
      final: "Qualifiés pour la finale",
    },
    enterEvening: (when: string, n: number) =>
      `Saisir ${when} · ${n} ${n <= 1 ? "épreuve" : "épreuves"} →`,
    enterWhen: {
      yesterday: "la soirée d'hier",
      tonight: "la soirée",
      tomorrow: "la soirée de demain",
    },
    enterDay: (day: string) => `la soirée du ${day}`,
    empty: "Aucune épreuve dans cet état.",
    emptyTab: {
      todo: "Rien à traiter : toutes les soirées sont prêtes ou saisies.",
      upcoming: "Aucune soirée dans les 7 prochains jours.",
      done: "Aucune soirée terminée ces 7 derniers jours.",
    },
    next: (event: string) => `Épreuve suivante · ${event} →`,
    placeToEnter: (place: number, of: number) => `Épreuve ${place} sur ${of} à saisir`,
    sent: (players: number) =>
      `Résultats envoyés, ${players} ${players <= 1 ? "joueur noté" : "joueurs notés"}.`,
    allDone: "Tout est saisi",
    lockOnSave:
      "Cette épreuve n'est pas encore verrouillée : enregistrer le résultat la verrouille maintenant.",
    noSheet:
      "Aucun résultat pour l'instant : une seule feuille par épreuve donne le podium des pronos et les points du Manager.",
    enterSheet: "Saisir la feuille de résultats",
    resultSaved: "Feuille de résultats enregistrée.",
    recompute: "Recalculer",
    computing: "Calcul…",
    correct: "Corriger la feuille de résultats",
    computeNote:
      "Chaque feuille enregistrée calcule les points des pronos puis ceux du Manager. « Recalculer » relance le même calcul en secours : les points sont remplacés, jamais ajoutés deux fois.",
    computed: (players: number) => `Points calculés pour ${playersCount(players)}.`,
    kpi: {
      predictions: "joueurs",
      total: "points donnés",
      atZero: "à 0 point",
      averageAndBest: (average: string, best: number) =>
        `Moyenne ${average} pts, meilleur score ${pts(best)}`,
    },
    detail: "Détail",
    noPrediction: "Personne n'a pronostiqué cette épreuve.",
  },
  startList: {
    title: "Liste de départ",
    back: "Épreuve",
    chosen: "Au départ",
    count: (n: number, max: number) => `${n} / ${max}`,
    empty: "Personne au départ pour l'instant : cherche un athlète ci-dessous.",
    seasonBest: (name: string) => `Meilleure marque de la saison de ${name}`,
    seasonBestPlaceholder: "SB",
    remove: (name: string) => `Retirer ${name}`,
    /** A long list (#3354): finding one of its athletes, and the rest of it. */
    filter: "Chercher dans la liste de départ",
    more: (n: number) => `Voir plus (${n})`,
    add: "Ajouter un athlète",
    search: "Rechercher un athlète",
    matches: "Athlètes trouvés",
    noMatch: "Aucun athlète ne correspond.",
    ofDiscipline: (discipline: string, n: number) =>
      `${n <= 1 ? "Athlète" : "Athlètes"} du ${discipline} (${n})`,
    noneOfDiscipline: (discipline: string) =>
      `Aucun athlète de cette catégorie n'a le ${discipline} dans ses disciplines : ajoute-la dans sa fiche athlète.`,
    toAthletes: "Ouvrir les athlètes",
    noDiscipline: (discipline: string) => `Pas de ${discipline} dans sa fiche`,
    notEntered: "Non engagé : l'enregistrement l'engage dans la compétition",
    addOne: "Ajouter",
    alreadyIn: "✓ Au départ",
    duplicate: (name: string) => `${name} est déjà au départ.`,
    full: `La liste de départ est complète (${MAX_START_LIST} athlètes).`,
    save: "Enregistrer la liste de départ",
    saving: "Enregistrement…",
    saved: (n: number) =>
      `✓ Liste de départ enregistrée : ${n} ${n <= 1 ? "athlète" : "athlètes"}.`,
    /** Athletes left out that players picked (#3049): what the admin confirms. */
    withdraw: {
      title: "Retirer du départ ?",
      players: (n: number) =>
        n <= 1 ? "Sur le podium d'un joueur" : `Sur le podium de ${playersCount(n)}`,
      body: (n: number) =>
        n === 1
          ? "Cet athlète ne sera plus proposé et sa cote est retirée. Les joueurs peuvent le remplacer jusqu'au verrouillage."
          : "Ces athlètes ne seront plus proposés et leurs cotes sont retirées. Les joueurs peuvent les remplacer jusqu'au verrouillage.",
      confirm: "Retirer et enregistrer",
      cancel: "Annuler",
    },
  },
  /** One or two athletes ranked only (#2382): what the admin is told before sending. */
  incompletePodium: {
    title: "Podium incomplet",
    /** « Les 1re et 2e places comptent comme d'habitude. La 3e ne rapporte rien, … ». */
    warning: (taken: number[], empty: number[]) =>
      `${taken.length === 1 ? `La ${place(taken[0]!)} place compte` : `Les ${namesFr(taken.map(place))} places comptent`} comme d'habitude. ${empty.length === 1 ? `La ${place(empty[0]!)} ne rapporte` : `Les ${namesFr(empty.map(place))} ne rapportent`} rien, et personne n'a le bonus du podium parfait.`,
    heat: (empty: number[]) =>
      `Vérifie la feuille : personne ${empty.length === 1 ? `à la ${place(empty[0]!)} place` : `aux ${namesFr(empty.map(place))} places`}.`,
    nobodyRanked: NOBODY_RANKED_HINT,
    cancel: "Annuler l'épreuve",
    confirm: "Je confirme : personne d'autre n'est classé",
  },
  /** The places the games count after the podium (#3027), on the results sheet and its check. */
  placesToEnter: {
    ask: (games: ("manager" | "manager_express" | "national_team")[], places: number) => {
      const names = {
        manager: "Manager",
        manager_express: "Manager express",
        national_team: "Ma sélection",
      };
      const count = places === 6 ? "six" : places === 8 ? "huit" : places;
      return `${namesFr(games.map((game) => names[game]))} : saisis les ${count} premiers.`;
    },
    missing: (places: number[]) =>
      places.length === 1
        ? `Il manque la ${place(places[0]!)} place.`
        : `Il manque les ${namesFr(places.map(place))} places.`,
    complete: "✓ Aucune place ne manque.",
  },
  /** « PB » or « SB » ticked with a mark that beats no known record (#2396), before sending. */
  recordGaps: {
    title: "À vérifier : records",
    line: (kind: "pb" | "sb", mark: string, known: string) =>
      `${kind === "pb" ? "PB" : "SB"} coché à ${mark}, mais sa fiche a déjà ${known}.`,
    kept: "Si tu envoies, la fiche garde la meilleure marque.",
  },
  performances: {
    title: "Feuille de résultats",
    back: "Épreuve",
    intro:
      "Une seule saisie par épreuve : les places 1 à 3 font le podium officiel des pronos, les marques et les records comptent pour French Track Manager. À l'enregistrement, les points des pronos et du Manager sont calculés. Une nouvelle saisie remplace la précédente.",
    empty: "Personne au départ : saisis d'abord la liste de départ.",
    podiumOnly: "Aucun jeu ne compte les places après le podium : le podium suffit.",
    missing: (missing: number, linedUp: number) =>
      linedUp === 0
        ? "Aucun athlète de cette épreuve n'est aligné dans une ligue Manager."
        : missing === 0
          ? linedUp === 1
            ? "✓ L'athlète aligné a une performance."
            : `✓ Les ${linedUp} athlètes alignés ont une performance.`
          : `${missing} ${missing <= 1 ? "athlète aligné sans performance" : "athlètes alignés sans performance"} (sur ${linedUp}) : sans performance, un aligné compte 0.`,
    linedUp: "Aligné",
    linedUpMissing: "Aligné · à saisir",
    status: "Statut",
    statusName: {
      none: "Non saisi",
      ok: "Arrivé",
      dns: "Non partant (DNS)",
      dnf: "Abandon (DNF)",
      dq: "Disqualifié (DQ)",
    },
    place: "Place",
    mark: "Marque",
    records: (name: string) => `Records de ${name}`,
    recordShort: { pb: "PB", sb: "SB", nr: "RN", ar: "RC", wr: "RM" },
    recordName: {
      pb: "Record perso",
      sb: "Meilleure marque de la saison",
      nr: "Record national",
      ar: "Record continental",
      wr: "Record du monde",
    },
    check: "Vérifier avant d'envoyer",
    checking: "Vérification en cours…",
    review: {
      title: "Vérifie avant d'envoyer",
      podium: "Podium",
      noMark: "sans marque",
      scored: "joueurs notés",
      perfect: "podiums parfaits",
      beatFrenchTrack: "ont battu FT",
      note: "Les points partent tout de suite chez tous les joueurs. Une erreur se corrige en renvoyant la feuille : les points sont remplacés, jamais ajoutés deux fois.",
      heatNote:
        "Une série ne donne pas de points de pronos : la feuille compte pour le Manager et les qualifiés.",
      correct: "Corriger",
      send: "Envoyer",
      sending: "Envoi en cours…",
    },
    confirmOutOfRange: "J'ai vérifié : enregistrer ces marques quand même",
    outOfRange: "Hors des valeurs habituelles",
    paste: {
      title: "Coller les résultats",
      hint: "Copie le tableau de la page de résultats World Athletics et colle-le ici : la feuille se pré-remplit. Vérifie-la, rien n'est envoyé avant « Envoyer ».",
      label: "Tableau de résultats",
      apply: "Pré-remplir la feuille",
      none: "Aucune ligne de résultat trouvée dans le texte collé.",
      matched: (n: number) => (n <= 1 ? `${n} athlète pré-rempli.` : `${n} athlètes pré-remplis.`),
      unmatched: (n: number) =>
        n <= 1 ? `${n} ligne non reconnue :` : `${n} lignes non reconnues :`,
    },
  },
  install: {
    action: "Installer l'appli",
    later: "Plus tard",
    // The three offers (#2597): the home card, the sheet after a podium, the iPhone reminders.
    card: {
      title: "Mets le jeu sur ton écran d'accueil",
      body: "Tes pronos s'ouvrent en un geste, et un rappel peut te prévenir avant le verrou.",
    },
    sheet: {
      title: "Ne rate pas le prochain verrou",
      body: "Installe l'appli, puis active les rappels : ton téléphone te prévient quand il te reste un podium à poser.",
      done: "C'est déjà fait",
    },
    reminders: {
      title: "Sur iPhone, il faut d'abord l'appli",
      body: "Apple n'autorise les rappels que pour les applis posées sur l'écran d'accueil. Installe-la, ouvre-la, puis reviens ici.",
    },
    // The page /installer (#2596): each step is [before, what to look for, after].
    page: {
      back: "Retour",
      home: "Aller à l'accueil",
      imageAlt:
        "French Track Prono sur l'écran d'accueil d'un téléphone, avec un rappel avant le verrou",
      title: "Installe l'appli",
      ios: {
        intro: "Trois gestes dans Safari, et le jeu est sur ton écran d'accueil.",
        steps: [
          ["Touche ", "Partager", ". Tu ne le vois pas ? Il est sous le bouton à trois points."],
          ["Choisis ", "Sur l'écran d'accueil", ""],
          ["Touche ", "Ajouter", ""],
        ],
        note: "Si l'appli te demande de te connecter, saisis le code reçu par e-mail. Le lien, lui, ouvre Safari.",
      },
      prompt: {
        intro: "Un seul geste, gratuit, sans passer par un store.",
        install: "Installer",
        installing: "Installation en cours…",
        benefits: [
          "Tes pronos s'ouvrent en un geste",
          "Un rappel avant le verrou, si tu l'actives",
          "Tout l'écran pour le jeu, sans barre d'adresse",
        ],
      },
      manual: {
        intro: "Trois gestes dans ton navigateur, et le jeu est sur ton écran d'accueil.",
        steps: [
          ["Ouvre le ", "menu", " de ton navigateur"],
          ["Choisis ", "Installer l'application", " ou «\u00a0Ajouter à l'écran d'accueil\u00a0»"],
          ["Confirme avec ", "Installer", " ou «\u00a0Ajouter\u00a0»"],
        ],
        note: "Tu ne trouves pas ? Ouvre cette page dans Chrome. Sur iPad, touche Partager dans Safari.",
      },
      inApp: {
        title: "Encore un pas avant d'installer",
        intro:
          "Tu lis cette page dans une autre appli, comme Instagram. Ouvre-la d'abord dans ton navigateur.",
        steps: [
          ["Touche les ", "trois points", " en haut de l'écran"],
          ["Choisis ", "Ouvrir dans le navigateur", ""],
        ],
        note: "Pas de trois points ? Copie le lien et colle-le dans Safari ou Chrome.",
        copy: "Copier le lien",
        copied: "Lien copié.",
        copyFailed: "La copie n'a pas marché. Recopie cette adresse :",
      },
      installed: {
        title: "L'appli est installée",
        running: "Tu l'utilises depuis ton écran d'accueil. Rien d'autre à faire.",
        done: "Ouvre French Track Prono depuis ton écran d'accueil.",
      },
    },
  },
  /** Back-office of the season trophies (#822). */
  /** Announcements and polls of the community block (#673), in the back-office. */
  adminPush: {
    title: "Notifications push",
    remaining: (n: number) =>
      n > 0
        ? `${n} envoi libre aujourd'hui sur 1. Les rappels automatiques ne comptent pas.`
        : "Envoi libre du jour déjà fait. Les rappels automatiques ne comptent pas. Reviens demain.",
    reuse: "Reprendre la dernière annonce",
    noAnnouncement: "Aucune annonce à reprendre.",
    titleLabel: "Titre",
    messageLabel: "Message",
    count: (used: number, max: number) => `${used} sur ${max}`,
    destinationLabel: "Où arrive le joueur en touchant la notification",
    destinations: {
      "/communaute": "La communauté",
      "/": "L'accueil",
      "/competitions": "Les compétitions",
      "/ligues": "Les ligues",
    },
    targetLabel: "Qui reçoit",
    targets: { all: "Tous", league: "Une ligue", competition: "Une compétition" },
    pickLeague: "Choisis une ligue",
    pickCompetition: "Choisis une compétition",
    audienceLoading: "Comptage des joueurs…",
    audience: (reached: number, muted: number) =>
      `${reached} ${reached > 1 ? "joueurs touchés" : "joueur touché"}${
        muted > 0
          ? `, ${muted} ${muted > 1 ? "ont coupé" : "a coupé"} FrenchTrack et ne recevront rien`
          : ""
      }.`,
    previewTitle: "Aperçu sur l'écran verrouillé",
    previewApp: "FrenchTrack",
    previewNow: "maintenant",
    previewEmpty: "Le titre et le message apparaissent ici.",
    test: "M'envoyer un test d'abord",
    testing: "Envoi du test…",
    tested: "Test envoyé sur tes appareils.",
    send: (n: number) => (n > 1 ? `Envoyer à ${n} joueurs` : `Envoyer à ${n} joueur`),
    sending: "Envoi en cours…",
    noOne: "Personne à prévenir avec cette cible.",
    countdown: (seconds: number) => `La notification part dans ${seconds} s.`,
    cancel: "Annuler l'envoi",
    sendNow: "Envoyer tout de suite",
    cancelled: "Envoi annulé. Rien n'est parti.",
    sent: "Notification envoyée.",
    historyTitle: "Derniers envois",
    historyNone: "Aucun envoi pour l'instant.",
    historyTest: "Test",
    historyCancelled: "Annulé",
    historyTarget: { all: "Tous les joueurs", league: "Une ligue", competition: "Une compétition" },
    received: (n: number) => (n > 1 ? `${n} reçues` : `${n} reçue`),
    failed: (n: number) => (n > 1 ? `${n} ratées` : `${n} ratée`),
    opened: (n: number) => (n > 1 ? `${n} ouvertes` : `${n} ouverte`),
  },
  adminCommunity: {
    tabsLabel: "Annonces, sondages et notifications",
    tabs: { announcements: "Annonces", polls: "Sondages", push: "Push" },
    title: "Annonces",
    subtitle:
      "Ce que tu publies ici s'affiche dans « Dans ma communauté » sur l'accueil de chaque joueur ; le dernier épisode, dans la carte « Le podcast FrenchTrack ».",
    announcementTitle: "Publier une annonce",
    kind: "Type",
    titleLabel: "Titre",
    subtitleLabel: "Sous-titre (facultatif)",
    linkLabel: "Lien (obligatoire pour un épisode)",
    linkRefused: "Adresse https seulement, ou une page de l'app qui commence par « / ».",
    linkDomain: (domain: string) => `Domaine affiché aux joueurs : ${domain}`,
    linkNoDomain: "Adresse https, ou une page de l'app qui commence par « / ».",
    previewTitle: "Aperçu sur l'accueil",
    previewTitlePlaceholder: "Le titre de l'annonce",
    publishWhen: "Publier",
    publishNow: "Maintenant",
    publishTonight: "Ce soir 19 h",
    publishTomorrow: "Demain 7 h",
    publishCustom: "Autre date",
    publishAtLabel: "Date de publication (heure de Paris)",
    removeWhen: "Retirer",
    removeDays3: "Après 3 jours",
    removeDays7: "Après 7 jours",
    removeManual: "À la main",
    missingTitle: "Ajoute un titre pour continuer",
    fixLink: "Corrige le lien pour continuer",
    submitLabel: {
      now: "Publier maintenant",
      tonight: "Programmer ce soir 19 h",
      tomorrow: "Programmer demain 7 h",
      custom: "Programmer à cette date",
    },
    publishing: "Publication…",
    published: "Annonce publiée ou programmée.",
    scheduledList: "Programmées",
    onlineList: "En ligne",
    scheduledFor: (at: string, notify: boolean) =>
      `Le ${at}, ${notify ? "avec notification" : "sans notification"}`,
    removedAt: (at: string) => `retrait le ${at}`,
    removedByHand: "retrait à la main",
    stats: (views: number, clicks: number, rate: number) =>
      `${views} ${views <= 1 ? "vue" : "vues"}, ${clicks} ${clicks <= 1 ? "clic" : "clics"}, ${rate} % ouvrent`,
    pollTitle: "Lancer un sondage",
    question: "Question (120 caractères au plus)",
    option: (n: number) => (n <= 2 ? `Réponse ${n}` : `Réponse ${n} (facultative)`),
    closesAt: "Clôture (heure de Paris)",
    create: "Lancer le sondage",
    creating: "Création…",
    created: "Sondage lancé.",
    listTitle: "En ligne",
    none: "Rien de publié pour l'instant.",
    remove: "Retirer",
    removing: "Retrait…",
    removeLabel: (title: string) => `Retirer « ${title} »`,
    pollSummary: (votes: number) => (votes <= 1 ? `${votes} vote` : `${votes} votes`),
    notify: "Prévenir les joueurs",
    notifyReach: (n: number) => `${n} ${n > 1 ? "joueurs" : "joueur"} avec FrenchTrack activé`,
    notifyHint:
      "Une notification part, une seule, aux joueurs qui ont gardé « FrenchTrack » allumé dans leurs rappels.",
    openPolls: "Sondages en cours",
    closedPolls: "Terminés",
    announcementsList: "Annonces",
    podcast: {
      newEpisode: "Nouvel épisode",
      readyTitle: "Prêtes à publier",
      ready: "Annonce prête : titre, sous-titre et lien d'écoute remplis depuis le podcast.",
      publishLabel: (title: string) => `Publier « ${title} »`,
      editLabel: (title: string) => `Modifier « ${title} »`,
      dismissLabel: (title: string) => `Ignorer « ${title} »`,
      edit: "Modifier",
      dismiss: "Ignorer",
      dismissing: "Un instant…",
      editTitle: "Annonce prête",
      feedTitle: "Flux du podcast",
      feedLabel: "Adresse du flux RSS (https://…)",
      feedHint:
        "Chez ton hébergeur de podcast, cherche « Flux RSS » ou « RSS feed » dans les réglages de l'émission, puis copie l'adresse. Chaque nouvel épisode arrive ici, prêt à publier.",
      save: "Enregistrer l'adresse",
      saving: "Enregistrement…",
      saved: "Adresse du flux enregistrée.",
    },
    pollResult: (option: string, percent: number, votes: number) =>
      `${option} : ${percent} %, ${votes <= 1 ? `${votes} vote` : `${votes} votes`}`,
  },
  adminTrophies: {
    title: "Trophées",
    subtitle:
      "Les statuettes de la saison : podiums des ligues, ligues Manager, top 10 du général et exploits.",
    awardTitle: "Attribuer",
    awardHelp:
      "Les trophées des ligues finies, des saisons Manager finies et des compétitions finies. Le top 10 du général attend la fin de la saison. Ils s'attribuent seuls chaque nuit ; ce bouton relance à la main. Relancer remplace les trophées de la saison, sans doublon, et n'annonce que les nouveaux.",
    seasonLabel: "Saison",
    award: "Attribuer les trophées",
    awarding: "Attribution en cours…",
    awarded: (season: string, count: number, fresh: number) =>
      `Saison ${season} : ${count} trophée${count > 1 ? "s" : ""} attribué${count > 1 ? "s" : ""}, ${fresh === 0 ? "aucun nouveau" : `${fresh} nouveau${fresh > 1 ? "x" : ""} annoncé${fresh > 1 ? "s" : ""}`}.`,
    witnessHelp:
      "Le Témoin d'or récompense les joueurs qui finissent une compétition devant ce compte. Sans compte, le trophée n'est pas proposé.",
    save: "Enregistrer",
    saving: "Enregistrement en cours…",
    cutoverTitle: "Début de saison",
    cutoverHelp:
      "La saison d'athlé va de cette date à la veille de la même date l'année suivante. Une compétition compte pour la saison de son dernier jour. Classement général, « Ce soir », trophées, badges de saison et Témoin d'or la suivent ; le SB des athlètes reste sur l'année civile.",
    currentSeason: (season: string, startsOn: string) =>
      `Saison en cours : ${season}, depuis le ${new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${startsOn}T00:00:00Z`))}.`,
    monthLabel: "Mois",
    dayLabel: "Jour",
    month: seasonMonth,
    cutover: (month: number, day: number) => `${day === 1 ? "1er" : day} ${seasonMonth(month)}`,
    changeCutover: "Changer la date",
    cutoverConfirmTitle: "Changer le début de saison ?",
    cutoverConfirmBody: (cutover: string) =>
      `Chaque saison commencera le ${cutover}. Les compétitions proches de la date peuvent changer de saison ; les trophées déjà attribués gardent la leur. Le changement est noté dans l'Historique.`,
    cutoverSaved: (cutover: string) => `La saison commence désormais le ${cutover}.`,
    /** The « Récompenses » tab: what the players win (#1315, #2308). */
    hubTitle: "Ce que gagnent les joueurs",
    backToRewards: "Récompenses",
    hub: {
      trophies: {
        name: "Trophées",
        help: "Podiums des ligues, exploits et attribution automatique.",
      },
      badges: { name: "Badges", help: "Part des joueurs actifs à chaque niveau." },
      witness: { name: "Témoin d'or", help: "Le compte de référence de la saison." },
    },
    toCheck: (n: number) => `${n} ${n === 1 ? "podium à vérifier" : "podiums à vérifier"}`,
    runTitle: "Dernière attribution automatique",
    runNever: "Aucune attribution automatique n'est encore passée.",
    runOk: (when: string, done: number) =>
      `${when} : ${done} ${done === 1 ? "trophée donné" : "trophées donnés"}.`,
    runFailed: (when: string, failed: number) =>
      `${when} : échec (${failed} ${failed === 1 ? "erreur" : "erreurs"}). Relance l'attribution.`,
    rollTitle: (season: string) => `Palmarès ${season}`,
    rollEmpty: "Aucun trophée n'est encore attribué cette saison.",
    rollEmptyLeague: "Aucun trophée de cette ligue cette saison.",
    rollFilter: "Filtrer le palmarès",
    leagueLabel: "Ligue",
    allLeagues: "Toutes les ligues",
    filter: "Afficher",
    exclude: "Exclure",
    excludeOf: (pseudo: string) => `Exclure ${pseudo}`,
    catalogTitle: "Les trophées",
    kinds: {
      general: {
        name: "Laurier",
        rule: "Finir dans le top 10 du classement général de la saison.",
      },
      league: { name: "Statuette de ligue", rule: "Finir sur le podium d'une ligue finie." },
      manager: { name: "Statuette Manager", rule: "Finir sur le podium d'une saison Manager." },
      pentathlon: { name: "Pentathlon", rule: "Finir en tête du pentathlon d'un championnat." },
      national_team: {
        name: "Ma sélection",
        rule: "Finir en tête de Ma sélection d'un championnat.",
      },
      chrono: { name: "Chrono figé", rule: "Un exploit de chrono, dans une ligue." },
      record: { name: "Record de ligue", rule: "Battre le record de points de sa ligue." },
      witness: { name: "Témoin d'or", rule: "Finir une compétition devant le compte de l'équipe." },
    },
    given: (n: number) => `${n} ${n === 1 ? "donné" : "donnés"} cette saison`,
    badgesTitle: "Badges",
    badgesHelp: "Part des joueurs actifs (au moins un point gagné) à chaque niveau.",
    badgesEmpty: "Aucun joueur actif pour l'instant.",
    levels: { bronze: "Bronze", silver: "Argent", gold: "Or" },
    badgeNobodyGold: "Personne en or : le niveau est peut-être trop dur.",
    badgeFewGold: "Or presque introuvable : moins de 1 % des joueurs actifs.",
    witnessPageTitle: "Témoin d'or",
    witnessCurrent: (pseudo: string) => `Compte de référence actuel : ${pseudo}.`,
    witnessNone: "Aucun compte de référence : le Témoin d'or n'est pas proposé.",
    witnessPick: "Compte de l'équipe",
    witnessChoose: "Choisir un compte",
    witnessPickHelp:
      "Seuls les comptes de l'équipe se choisissent. En cours de saison, le changement attend la saison suivante, sauf pour corriger une erreur.",
    witnessCorrect: "Corriger une erreur",
    witnessSavedPick: "Compte de référence enregistré, noté dans l'Historique.",
    witnessUnchanged: "C'est déjà le compte de référence.",
    witnessNotTeam: "Seuls les comptes de l'équipe se choisissent.",
    witnessPendingSaved:
      "La saison est en cours : le changement attend la suivante, noté dans l'Historique. Coche « Corriger une erreur » pour le faire maintenant.",
    witnessWaiting: (pseudo: string, season: string) =>
      `En attente : ${pseudo}, à partir de la saison ${season}.`,
  },
  adminExclusion: {
    title: "Exclure d'un classement",
    back: "Récompenses",
    flagsTitle: "podium à vérifier",
    flagTitle: (pseudos: string[], league: string) =>
      `${pseudos[0]} et ${pseudos.length - 1 === 1 ? "1 autre compte" : `${pseudos.length - 1} autres comptes`}, ${league}`,
    flagBody: (pseudos: string[], same: number, events: number, sameDay: boolean) =>
      `${namesFr(pseudos)} ont posé les mêmes podiums, à la même minute, sur ${same} finales sur ${events}.${sameDay ? ` Ces ${pseudos.length} comptes ont été créés le même jour.` : ""}`,
    seeAndExclude: "Voir et exclure",
    keep: "Rien à reprocher",
    keeping: "Enregistrement en cours…",
    kept: "Podium gardé tel quel. Noté dans l'Historique.",
    undo: "Annuler",
    undoing: "Annulation en cours…",
    flagsError: "Les podiums à vérifier n'ont pas pu être chargés.",
    whyTitle: "pourquoi l'app l'a signalé",
    whySame: (others: string[], same: number, events: number) =>
      `Mêmes podiums que ${namesFr(others)}, posés à la même minute, sur ${same} finales sur ${events}.`,
    whySameDay: (n: number) => `Les ${n} comptes ont été créés le même jour.`,
    whyNote:
      "Signaux calculés en base, sur les pronos seulement. Aucune adresse ni appareil montrés.",
    rankingTitle: "quel classement",
    general: "Classement général",
    choice: (name: string, season: string) => `${name}, ${season}`,
    choiceHint: (rank: number | null, players: number) =>
      rank === null ? "pas classé" : `${ordinal(rank)} sur ${players}`,
    linked: (pseudos: string[]) =>
      `Exclure aussi ${pseudos.length === 1 ? "le compte lié" : `les ${pseudos.length} comptes liés`} (${pseudos.join(", ")})`,
    reasonTitle: "motif, jamais montré aux joueurs",
    reason: {
      multi_account: "Multi-compte",
      copied_predictions: "Pronos copiés",
      other: "Autre",
    },
    podiumTitle: "le podium refait",
    podium: "Podium après l'exclusion",
    was: (rank: number) => `était ${ordinal(rank)}`,
    unchanged: "inchangé",
    noPoints: "Personne n'a encore de points dans ce classement.",
    hintNoChange: (n: number) =>
      `${n > 1 ? "Aucun n'était" : "Il n'était pas"} sur le podium : rien ne change pour les autres.`,
    hintChange: (excluded: number[], entrants: number[]) =>
      `${excluded.length > 1 ? `Les ${excluded.length} comptes étaient ${namesFr(excluded.map(ordinal))}` : `Il était ${ordinal(excluded[0]!)}`} : ${entrants.length === 0 ? "les suivants montent." : `${namesFr(entrants.map((r) => `le ${ordinal(r)}`))} ${entrants.length > 1 ? "entrent" : "entre"} sur le podium.`}`,
    hintLinked: "Un compte lié entre sur le podium : pense à l'exclure aussi.",
    go: (n: number) =>
      n > 1 ? `Exclure les ${n} comptes et refaire le podium` : "Exclure et refaire le podium",
    going: "Exclusion en cours…",
    goNote:
      "Ses pronos restent. Il ne sort que de ce classement, et l'Historique permet de revenir à l'état d'avant.",
    done: (n: number) =>
      `${n > 1 ? `${n} comptes exclus` : "Exclu"} de ce classement. Podium refait.`,
    doneNote:
      "Les nouveaux du podium reçoivent leur célébration. Le fil de la ligue dit « Podium mis à jour », sans nommer personne. Motif noté dans l'Historique.",
    undone: "Exclusion annulée : le classement et les trophées sont revenus à l'état d'avant.",
    undoFailed: "L'annulation n'a pas pu se faire ici. Passe par l'Historique.",
  },
  /** What the games of a championship share. */
  championship: {
    linkCopied: "Lien copié : colle-le où tu veux.",
    /** The ranking of a game (#2341, #2344). */
    me: "Toi",
    ranking: "Classement",
    podium: "Podium",
    provisional: "provisoire",
    provisionalOf: (competition: string) => `${competition}, classement provisoire`,
    seeRanking: "Voir le classement",
    place: (rank: number, players: number) =>
      `${ordinal(rank)} sur ${players.toLocaleString("fr-FR")} joueur${players > 1 ? "s" : ""}`,
  },
  /** « Ma sélection » (#2098, boards/2098 overviews 1 to 3): a player picks their French team. */
  nationalTeam: {
    title: "Ma sélection",
    intro: (competition: string, size: number, when: string) =>
      `${competition}. Choisis ${frenchAthletes(size)} avant ${when}.`,
    lockedIntro: (competition: string) => `${competition}. Fermé : plus rien ne change.`,
    /** The card on the competition page. */
    card: {
      toDoTitle: "Fais ta sélection",
      toDo: (size: number, when: string) =>
        `Choisis ${frenchAthletes(size)} avant ${when}. Qui rapportera le plus ?`,
      started: (picked: number, size: number, when: string) =>
        `${athletesCount(picked)} sur ${size}. Fermeture ${when}.`,
      done: (when: string) =>
        `Ta sélection est complète. Modifiable jusqu'à la fermeture, ${when}.`,
      locked: "Fermé : revois ta sélection.",
    },
    team: "Tes athlètes",
    count: (picked: number, size: number) => `${picked} / ${size}`,
    women: (n: number) => (n <= 1 ? "femme" : "femmes"),
    men: (n: number) => (n <= 1 ? "homme" : "hommes"),
    /** Under the count, once saved: what is still missing, else how many places are left. */
    standing: (left: number, women: number, men: number) => {
      if (left === 0) return "Complet et enregistré. Retire un athlète pour changer.";
      const missing = [
        ...(women > 0 ? [`${women} ${women === 1 ? "femme" : "femmes"}`] : []),
        ...(men > 0 ? [`${men} ${men === 1 ? "homme" : "hommes"}`] : []),
      ];
      if (missing.length === 0)
        return `Enregistré. Encore ${left} ${left === 1 ? "place" : "places"}, choisis qui tu veux.`;
      if (missing.length === 1 && women + men === left)
        return left === 1
          ? `La dernière place est pour ${women ? "une femme" : "un homme"}.`
          : `Les ${left} dernières places sont pour des ${women ? "femmes" : "hommes"}.`;
      return `Il faut encore au moins ${namesFr(missing)}.`;
    },
    /** After the lock: an incomplete team counts as it is. */
    lockedStanding: (left: number) =>
      left === 0 ? "Ta sélection est complète." : "Ta sélection compte telle quelle.",
    saving: "Enregistrement en cours…",
    share: "Partager ma sélection",
    shareText: (competition: string) =>
      `Ma sélection, ${competition} : j'ai choisi mon équipe de France. Et toi, tu prends qui ?`,
    rules: {
      title: "Comment on marque des points",
      selected: "Ton athlète est vraiment sélectionné",
      rare: (percent: number, players: number) =>
        `Moins de ${percent} % des joueurs l'ont pris (à partir de ${players} joueurs)`,
      bonus: (points: number) => `+${points}`,
      final: "Il finit de la 1re à la 8e place d'une finale, hors relais",
      finalPoints: (first: number, last: number) => `${first} à ${last}`,
    },
    athletes: "Athlètes français",
    athletesCount: (n: number) => athletesCount(n),
    search: "Nom ou épreuve",
    family: "Famille",
    everyFamily: "Toutes les familles",
    gender: "Femmes ou hommes",
    genders: { all: "Tous", F: "Femmes", M: "Hommes" },
    pick: "Choisir",
    pickLabel: (name: string) => `Choisir ${name}`,
    remove: "Retirer",
    removeLabel: (name: string) => `Retirer ${name}`,
    more: "Voir plus",
    noAthlete: "Aucun athlète ne correspond.",
    clear: "Tout afficher",
    notPlayed: "Tu n'as pas fait ta sélection pour ce championnat.",
    seeCompetition: "Voir la compétition",
    /** After the real selection (#2343, boards/2098 overview 5). */
    announcement: {
      intro: (day: string) => `Annonce officielle du ${day}.`,
      title: (going: number, of: number) => `${going} sur ${of} ${going <= 1 ? "part" : "partent"}`,
      /** « 15 points : 11 sélectionnés, et 4 pour 2 choix rares. » */
      points: (total: number, going: number, rare: number, bonus: number) => {
        if (going === 0) return "0 point pour l'instant.";
        const selected = `${going} ${going === 1 ? "sélectionné" : "sélectionnés"}`;
        const more =
          bonus > 0 ? `, et ${bonus} pour ${rare} choix ${rare === 1 ? "rare" : "rares"}` : "";
        return `${points(total)} : ${selected}${more}.`;
      },
      rare: "choix rare",
      notSelected: { F: "pas retenue", M: "pas retenu" },
      next: (others: number, day: string) =>
        others === 1
          ? `Il en reste un qui peut encore être appelé le ${day}.`
          : `Tes ${others} autres peuvent encore être appelés le ${day}.`,
      greatAbsent: "Le grand absent",
      wanted: (percent: number, gender: "F" | "M", mine: boolean) =>
        `${percent} % des joueurs ${gender === "F" ? "l'auraient emmenée" : "l'auraient emmené"}.${mine ? " Toi aussi." : ""}`,
      shareText: (competition: string, going: number, of: number) =>
        `Ma sélection, ${competition} : ${going} de mes ${athletesCount(of)} ${going <= 1 ? "part" : "partent"}. Et toi ?`,
      card: (going: number, of: number, total: number) =>
        `L'annonce est tombée : ${going} sur ${of} ${going <= 1 ? "part" : "partent"}, ${points(total)}.`,
    },
    /** During the championship, then once it is over (#2344, boards/2098 overview 6). */
    summary: {
      intro: (competition: string, over: boolean) =>
        over ? `${competition}, résultats officiels.` : `${competition}, points provisoires.`,
      card: (total: number, over: boolean) =>
        over
          ? `Terminé : ${points(total)}. Vois ton bilan et le classement.`
          : `${points(total)} pour l'instant. Vois ton bilan et le classement.`,
      total: (total: number) => pts(total),
      place: (place: string, inLeague: string | null) =>
        inLeague ? `${place}, ${inLeague}` : place,
      inLeague: (rank: number, league: string) => `${ordinal(rank)} dans ${league}`,
      /** « Tes 15 ont rapporté 22 des 31 points de la France. »; France has one at least. */
      share: (picked: number, mine: number, france: number) => {
        const who = picked === 1 ? "Ton athlète" : `Tes ${picked}`;
        const [has, hasNot] = picked === 1 ? ["a", "n'a"] : ["ont", "n'ont"];
        const which = france === 1 ? "le seul point" : `${mine} des ${france} points`;
        return mine === 0
          ? `${who} ${hasNot} rapporté aucun des points de la France (${france}).`
          : `${who} ${has} rapporté ${which} de la France.`;
      },
      noPoints: (over: boolean) =>
        over
          ? "La France n'a marqué aucun point en finale."
          : "La France n'a pas encore marqué de point en finale.",
      yours: "Tes points",
      none: "Aucun point pour l'instant.",
      announcement: "À l'annonce",
      selected: (going: number, rare: number) =>
        `${going} ${going <= 1 ? "sélectionné" : "sélectionnés"}${rare > 0 ? `, ${rare} choix ${rare === 1 ? "rare" : "rares"}` : ""}`,
      forgotten: (n: number) => (n === 1 ? "Le point oublié" : `Les ${n} points oubliés`),
      /** « 5e du 5000 m, 7e du 10 000 m ». */
      places: (places: { event: string; place: number }[]) =>
        places.map(({ event, place }) => `${ordinal(place)} ${ofEvent(event)}`).join(", "),
      shareResult: "Partager mon bilan",
      shareText: (competition: string, total: number) =>
        `Ma sélection, ${competition} : ${points(total)}. Et toi ?`,
    },
    /** The ranking and the team of a league mate (#2344, boards/2098 overviews 4, 9 and 10). */
    ranking: {
      label: "Classement de Ma sélection",
      show: "Afficher",
      everyone: "Tous les joueurs",
      open: "Touche un joueur pour voir sa sélection.",
      empty: "Le classement arrive avec l'annonce officielle.",
      emptyLeague: "Personne n'a fait sa sélection dans cette ligue.",
    },
    mate: {
      common: (n: number) => (n === 0 ? "Rien en commun" : `${n} en commun`),
      apart: (n: number) =>
        n === 0
          ? "Vous avez fait exactement les mêmes choix."
          : n === 1
            ? "1 choix vous sépare."
            : `${n} choix vous séparent.`,
      team: "Sa sélection",
      unreadable: "Cette sélection n'a pas pu être chargée. Réessaie.",
      theirs: (n: number, common: number) =>
        common === 0 ? "Ses athlètes" : n === 1 ? "Son autre choix" : `Ses ${n} autres`,
      mine: (n: number, common: number) =>
        common === 0 ? "Tes athlètes" : n === 1 ? "Ton autre choix" : `Tes ${n} autres`,
    },
  },
  /** A player answers the championship pentathlon (#1833, boards/1833 overviews 1 to 4). */
  pentathlon: {
    title: "Le pentathlon",
    intro: (dates: string, total: string) => `${dates}. Cinq questions, jusqu'à ${total} points.`,
    /** The card on the competition page. */
    card: {
      toDo: (when: string) => `Cinq questions sur tout le championnat. Fermeture ${when}.`,
      started: (answered: number, when: string) =>
        `${answered} ${answered <= 1 ? "réponse" : "réponses"} sur 5. Fermeture ${when}.`,
      done: (when: string) =>
        `Tes cinq réponses sont là. Modifiables jusqu'à la fermeture, ${when}.`,
      locked: "Fermé : vois où en sont tes réponses.",
      over: "Terminé : ton bilan et le classement.",
    },
    steps: "Tes cinq réponses",
    step: (n: number, answered: boolean) =>
      `Question ${n}, ${answered ? "répondue" : "sans réponse"}`,
    /** Under a question: what it is worth, then the line of the admin. */
    worth: (points: string) => `${points} points.`,
    worthNumber: (points: string, gap: string) =>
      `${points} points si c'est juste, ${gap} de moins par écart.`,
    number: "Ta réponse, un nombre",
    less: "Un de moins",
    more: "Un de plus",
    yesNo: { yes: "Oui", no: "Non" },
    noFamily: "Aucune famille",
    otherCountry: "Un autre pays",
    search: "Chercher un athlète",
    searchHint: "Nom ou pays",
    searching: "Recherche en cours…",
    noAthlete: "Aucun athlète à ce nom dans la compétition.",
    noAthleteYet: "Les engagés ne sont pas encore connus. Reviens avant la fermeture.",
    before: "Avant",
    next: "Suivant",
    skip: "Passer",
    finish: "Terminer",
    saving: "Enregistrement en cours…",
    saved: "Réponse enregistrée",
    /** The five answers together. */
    savedTitle: "C'est enregistré",
    missingTitle: (n: number) => `Il en manque ${n}`,
    changeUntil: (when: string) =>
      `Tu peux tout changer jusqu'au départ de la première épreuve, ${when}.`,
    missingHint: (when: string) =>
      `Tes réponses sont gardées. Complète avant le départ de la première épreuve, ${when}.`,
    noAnswer: "Pas de réponse",
    change: "Changer",
    changeLabel: (n: number) => `Changer la réponse ${n}`,
    answer: "Répondre",
    answerLabel: (n: number) => `Répondre à la question ${n}`,
    share: "Partager avec mes ligues",
    shareText: (competition: string) =>
      `Le pentathlon, ${competition} : cinq questions sur tout le championnat. Tu réponds quoi ?`,
    /** After the lock (#2341, boards/1833 overviews 5 and 6). */
    follow: {
      /** `day`: the day of the championship, null outside its dates. */
      locked: (day: number | null, played: boolean) =>
        `${day === null ? "" : `Jour ${day}. `}${played ? "Tes" : "Les"} réponses sont verrouillées.`,
      over: (iso: string) =>
        `Terminé. Résultats officiels du ${new Date(iso).toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "Europe/Paris",
        })}.`,
      won: "Déjà gagnés",
      left: (n: number) =>
        n === 0 ? "Plus aucune question en jeu" : `${n} question${n > 1 ? "s" : ""} encore en jeu`,
      score: (points: string, total: string) => `${points} / ${total}`,
      questions: "Tes cinq réponses",
      said: (answer: string) => `Tu as dit ${answer}`,
      right: "Juste",
      result: (answers: string) => `Résultat : ${answers}`,
      running: "Encore en jeu",
      soFar: (answer: string) => `${answer} pour l'instant`,
      leading: (tied: boolean) =>
        tied ? "En tête à égalité pour l'instant" : "En tête pour l'instant",
      ahead: (name: string) => `${name} en tête pour l'instant`,
      tiedAhead: (n: number) => `${n} à égalité en tête pour l'instant`,
      notPlayed: "Tu n'as pas répondu à ce pentathlon.",
      notPlayedRanking: "Regarde qui mène parmi les joueurs.",
      notPlayedYet: "Le classement des joueurs arrive avec la première réponse validée.",
      share: "Partager mon pentathlon",
      shareText: (competition: string, points: string, total: string) =>
        `Mon pentathlon, ${competition} : ${points} points sur ${total}. Et toi ?`,
    },
    ranking: {
      label: "Classement du pentathlon",
      empty: "Le classement arrive avec la première réponse validée.",
    },
  },
  /** The championship pentathlon in the back-office (#2339, boards/1833 overview 7). */
  adminPentathlon: {
    title: "Pentathlon",
    dates: (name: string, from: string, to: string) => `${name}, ${from} au ${to}`,
    introNew: (total: string) =>
      `Cinq questions déjà proposées, ${total} points en tout. Change ce que tu veux avant de publier : après, plus rien ne bouge.`,
    introDraft: (total: string) =>
      `Brouillon enregistré, ${total} points en tout. Change ce que tu veux avant de publier : après, plus rien ne bouge.`,
    introPublished: (total: string, on: string) =>
      `Publié le ${on}, ${total} points en tout. Plus rien ne bouge.`,
    question: "Question",
    answerType: "Type de réponse",
    types: {
      number: "Un nombre",
      choice: "Un choix",
      country: "Un pays",
      athlete: "Un athlète",
      family: "Une famille",
      yes_no: "Oui ou non",
    },
    /** The line under a folded question. */
    summary: {
      number: (gap: string) => `Un nombre, ${gap} points de moins par écart`,
      choice: (n: number) => `Un choix, ${n} réponses`,
      country: "Un pays",
      athlete: "Un athlète, engagé dans la compétition",
      family: "Une famille",
      yes_no: "Oui ou non",
    },
    help: "Précision pour les joueurs (facultatif)",
    points: "Points si juste",
    pointsPerGap: "Perdus par écart",
    choices: "Choix proposés, 2 à 8",
    choice: (n: number) => `Choix ${n}`,
    removeChoice: (n: number) => `Retirer le choix ${n}`,
    addChoice: "Ajouter un choix",
    opening: "Ouverture aux joueurs",
    lockTitle: "Verrou au départ de la première épreuve.",
    lockHelp: "Il suit les horaires de la compétition.",
    lockAt: (at: string) => `Départ de la première épreuve : ${at}.`,
    noEvent: "Aucune épreuve au programme : ajoute-les avant de publier.",
    save: "Enregistrer le brouillon",
    saving: "Enregistrement en cours…",
    saved: "Brouillon enregistré.",
    publish: "Publier le pentathlon",
    publishing: "Publication en cours…",
    published: "Pentathlon publié : les joueurs le verront à l'ouverture.",
    preview: "Voir comme un joueur",
    previewing: "Ouverture en cours…",
    /** The error of one question: « Question 3 : … ». */
    atQuestion: (n: number, error: string) => `Question ${n} : ${error}`,
    /** « Voir comme un joueur »: the saved draft as the players will read it. */
    previewTitle: "Comme un joueur",
    previewIntro:
      "Les cinq questions telles que les joueurs les liront, sans pouvoir répondre ici.",
    previewPoints: (points: string) => `${points} points si juste`,
    previewLine: (summary: string, points: string) => `${summary} · ${points} points si juste`,
    previewYesNo: ["Oui", "Non"],
    previewBack: "Retour au réglage",
    /** The five proposed questions (boards/1833); the admin changes them before publishing. */
    defaults: {
      questions: [
        {
          label: "Combien de médailles pour la France ?",
          help: "Or, argent et bronze, relais compris.",
        },
        { label: "Quel pays en tête des médailles ?" },
        { label: "Combien de records du monde ?" },
        { label: "Qui repart avec le plus de médailles ?" },
        { label: "Quelle famille offre sa première médaille à la France ?" },
      ],
      recordChoices: ["Aucun", "Un seul", "Deux", "Trois ou plus"],
    },
  },
  /** « Ma sélection » in the back-office (#2342, boards/2098 overview 7). */
  adminNationalTeam: {
    title: "Ma sélection",
    dates: (name: string, from: string, to: string) => `${name}, ${from} au ${to}`,
    intro: "Règle tout avant de publier : après, plus rien ne bouge.",
    introPublished: (on: string) => `Publié le ${on}. Plus rien ne bouge.`,
    datesTitle: "Les dates",
    opensOn: "Ouverture",
    lockAt: "Verrou",
    lockHelp: "Mets le verrou avant l'annonce officielle. Heure de Paris.",
    teamTitle: "La sélection",
    teamSize: "Athlètes à choisir",
    minPerGender: "Minimum par sexe",
    announcementTitle: "À l'annonce",
    selectionPoints: "Points par athlète sélectionné",
    rareBonus: "Bonus choix rare",
    rareBelowPercent: "Rare sous (en %)",
    rareMinPlayers: "Joueurs minimum pour le bonus",
    finalsTitle: "En finale",
    place: (rank: number) => ordinal(rank),
    relays: "Les relais ne comptent pas.",
    french: (n: number) =>
      n > 1 ? `${n} athlètes français dans l'app` : `${n} athlète français dans l'app`,
    frenchByGender: (women: number, men: number) =>
      `${women} ${women > 1 ? "femmes" : "femme"} et ${men} ${men > 1 ? "hommes" : "homme"}.`,
    frenchHelp:
      "Un athlète absent de l'app ne peut pas être choisi. Complète la liste avant l'ouverture.",
    seeFrench: "Voir les athlètes français",
    newTab: "(nouvel onglet)",
    save: "Enregistrer le brouillon",
    saving: "Enregistrement en cours…",
    saved: "Brouillon enregistré.",
    publish: "Publier Ma sélection",
    publishing: "Publication en cours…",
    published: "Ma sélection est publiée : les joueurs la verront à l'ouverture.",
    selectionLater: (when: string) =>
      `La vraie sélection se saisit ici, une fois les choix fermés : ${when}.`,
    rules: "Les réglages publiés",
  },
  /** The real selection in the back-office (#2343, boards/2098 overview 8). */
  adminNationalSelection: {
    title: "La vraie sélection",
    intro: (competition: string, players: number) =>
      `${competition}. ${
        players === 0
          ? "Aucun joueur n'a fait la sienne."
          : `${playersCount(players)} ${players === 1 ? "a fait la sienne" : "ont fait la leur"}.`
      }`,
    publishedOn: (when: string) =>
      `Publiée le ${when}. Ajoute des noms à la liste ou corrige-la, puis publie à nouveau.`,
    names: "Colle les noms annoncés, un par ligne",
    announcedOn: "Date de l'annonce",
    nextOn: "Prochaine annonce (facultatif)",
    counts: "Les noms lus",
    recognised: (n: number) => (n <= 1 ? "reconnu" : "reconnus"),
    toCheck: "à vérifier",
    missing: (n: number) => (n <= 1 ? "absent de l'app" : "absents de l'app"),
    isIt: (name: string, event: string | null) => `C'est ${name}${event ? `, ${event}` : ""} ?`,
    /** What tells a man from a woman of the same name in the list: « Camille Exemple, femmes ». */
    named: (name: string, sex: "F" | "M" | null) =>
      sex ? `${name}, ${sex === "F" ? "femmes" : "hommes"}` : name,
    both: (name: string) =>
      `Un homme et une femme portent ce nom. Pour les deux, écris deux lignes : « ${name}, femmes » et « ${name}, hommes ».`,
    yes: "Oui",
    no: "Non",
    yesLabel: (read: string, name: string) => `Oui, ${read} est ${name}`,
    noLabel: (read: string, name: string) => `Non, ${read} n'est pas ${name}`,
    answers: "Tes réponses",
    answer: (read: string, name: string, same: boolean) =>
      same ? `${read} est ${name}` : `${read} n'est pas ${name}`,
    undo: "Annuler",
    undoLabel: (read: string, name: string) => `Annuler la réponse : ${read}, ${name}`,
    unreadable: (lines: string[]) =>
      `${lines.length === 1 ? "Cette ligne n'est pas un nom" : "Ces lignes ne sont pas des noms"} : ${lines.join(" · ")}. Corrige ${lines.length === 1 ? "la" : "les"} dans la liste.`,
    absent: (names: string[]) => namesFr(names),
    absentHelp: (n: number) =>
      n === 1
        ? "Personne n'a pu choisir cet athlète. Crée sa fiche pour que ses points comptent dans le total de la France, sinon la publication l'ignore."
        : "Personne n'a pu les choisir. Crée-les pour que leurs points comptent dans le total de la France, sinon la publication les ignore.",
    genders: { F: "Femme", M: "Homme" },
    create: (n: number) => (n === 1 ? "Créer cet athlète" : `Créer ces ${n} athlètes`),
    creating: "Création en cours…",
    removed: (names: string[]) =>
      `${names.length === 1 ? "Ce nom n'est" : "Ces noms ne sont"} plus dans la liste, la publication ${names.length === 1 ? "le" : "les"} retire : ${namesFr(names)}.`,
    toCheckFirst: (n: number) => `Encore ${n} ${n === 1 ? "nom" : "noms"} à vérifier`,
    publish: "Publier la sélection",
    publishAgain: "Publier à nouveau",
    publishing: "Publication en cours…",
    done: "Sélection publiée : les joueurs voient leurs points.",
    help: "Les joueurs verront leurs points dès la publication. Tu pourras ajouter d'autres noms ou corriger, tout est noté dans l'Historique.",
  },
  /** The right answers of the pentathlon (#2340, boards/1833 overview 8). */
  adminPentathlonAnswers: {
    title: "Les réponses",
    players: (n: number) =>
      n === 0
        ? "Aucun joueur n'a répondu."
        : `${n} ${n <= 1 ? "joueur a" : "joueurs ont"} répondu.`,
    list: "Les cinq réponses",
    toType: "À saisir",
    /** Several right answers: a tie. */
    tied: {
      athlete: (n: number) => `${n} athlètes à égalité`,
      other: (n: number) => `${n} réponses à égalité`,
    },
    allRight: "Toutes seront comptées justes.",
    /** What the app counted: the text of a question is free, the admin compares. */
    proposed: {
      number: "D'après les résultats : podiums français, relais compris.",
      country: "D'après les résultats : l'or d'abord, puis l'argent et le bronze.",
      athlete: "D'après les résultats : podiums individuels, sans les relais.",
      family: "D'après les résultats : premier podium français.",
    } as Record<string, string>,
    waiting: (n: number) =>
      n === 1
        ? "Proposition après le résultat d'une finale."
        : `Proposition après le résultat de ${n} finales.`,
    validated: "Validé",
    /** A result corrected after the validation. */
    differs: (answer: string) => `Les résultats donnent maintenant : ${answer}.`,
    validate: "Valider",
    validating: "Validation…",
    validateLabel: (n: number) => `Valider la réponse ${n}`,
    type: "Saisir",
    typeLabel: (n: number) => `Saisir la réponse ${n}`,
    other: "Saisir une autre réponse",
    otherLabel: (n: number) => `Saisir une autre réponse à la question ${n}`,
    correct: "Corriger",
    correctLabel: (n: number) => `Corriger la réponse ${n}`,
    saved: "Réponse validée, points calculés.",
    rank: "Calculer le classement final",
    rankAgain: "Relancer le calcul",
    ranking: "Calcul en cours…",
    ranked: "Classement final calculé.",
    rankedOn: (at: string) => `Classement final calculé le ${at}.`,
    left: (n: number) =>
      `Encore ${n} ${n === 1 ? "réponse" : "réponses"} à valider. Une correction reste possible après, notée dans l'Historique.`,
    correctable: "Une correction reste possible, notée dans l'Historique.",
    /** The form of one question. */
    question: (n: number) => `Question ${n}`,
    severalHint: "À égalité, choisis toutes les bonnes réponses.",
    chosen: "Bonnes réponses choisies",
    remove: (name: string) => `Retirer ${name}`,
    addCountry: "Ajouter un pays",
    choose: "Choisir",
    number: "La bonne réponse, un nombre",
    save: "Valider la réponse",
    cancel: "Annuler",
  },
  adminFunFacts: {
    heading: "Le saviez-vous ?",
    subtitle:
      "Un fait d'athlé en haut de l'accueil des joueurs. Un fait lié à une compétition, une discipline ou des dates passe en premier ces jours-là. La source reste ici, les joueurs ne la voient pas.",
    switchTitle: "La carte",
    on: "La carte est affichée sur l'accueil.",
    off: "La carte est masquée pour tous les joueurs.",
    switchOff: "Masquer la carte",
    switchOn: "Afficher la carte",
    switched: "C'est fait : l'accueil suit dès sa prochaine ouverture.",
    addTitle: "Ajouter un fait",
    bank: (count: number) => `La banque, ${count} fait${count > 1 ? "s" : ""}`,
    empty: "Aucun fait pour l'instant : ajoute le premier.",
    disabled: "Désactivé",
    title: "Titre (60 caractères au plus)",
    body: "Texte (280 caractères au plus)",
    tag: "Étiquette",
    source: "Source (pour l'admin seulement)",
    tie: "En premier ces jours-là (facultatif)",
    tieHelp:
      "Une compétition : pendant ses dates. Une discipline : un jour où elle est au programme. Des dates : entre ces deux jours.",
    competition: "Compétition",
    discipline: "Discipline",
    none: "Aucune",
    startsOn: "Du",
    endsOn: "Au",
    active: "Actif : les joueurs le voient",
    add: "Ajouter le fait",
    added: "Fait ajouté.",
    save: "Enregistrer",
    saved: "Fait enregistré.",
    saving: "Enregistrement en cours…",
    delete: "Supprimer…",
    confirmDelete:
      "Le fait disparaît de la banque. Pour le garder sans l'afficher, décoche « Actif ».",
    confirm: "Supprimer définitivement",
    deleteOne: (title: string) => `Supprimer définitivement « ${title} »`,
    deleting: "Suppression en cours…",
    deleted: "Fait supprimé.",
  },
  adminLog: {
    title: "Historique",
    subtitle: "Toutes les actions des admins. Aucune ligne ne peut être modifiée ni effacée.",
    categories: "Type d'action",
    category: {
      all: "Tout",
      security: "Sécurité",
      results: "Résultats",
      settings: "Réglages",
      moderation: "Modération",
    },
    filters: "Filtrer l'historique",
    admin: "Admin",
    since: "Depuis le",
    allAdmins: "Tous",
    apply: "Filtrer",
    clear: "Effacer",
    empty: "Aucune action pour ces filtres.",
    lines: "Actions",
    kind: {
      set_start_list: "Liste de départ",
      set_results: "Résultat saisi",
      run_scoring: "Points calculés",
      set_tolerance: "Réglages d'une discipline modifiés",
      edit_athlete: "Athlète modifié",
      edit_competition: "Compétition modifiée",
      publish_competition: "Compétition publiée",
      set_odds: "Cotes enregistrées",
      set_rule: "Barème modifié",
      moderate_league: "Ligue modérée",
      moderate_player: "Joueur modéré",
      create_discipline: "Discipline créée",
      delete_discipline: "Discipline supprimée",
      moderate_club: "Club modifié",
      set_manager_rules: "Règles Manager modifiées",
      set_performances: "Feuille de résultats saisie",
      run_manager_scoring: "Points Manager calculés",
      lock_event: "Épreuve verrouillée par le résultat",
      reopen_event: "Pronos rouverts",
      cancel_event: "Épreuve annulée",
      restore_event: "Épreuve rétablie",
      set_season_cutover: "Début de saison modifié",
      set_club_min_players: "Minimum de joueurs du classement des clubs modifié",
      set_race_history: "Courses des athlètes",
      apply_manager_prices: "Prix Manager appliqués",
      review_suggestion: "Suggestion traitée",
      set_joker: "Joker modifié",
      cut_joker: "Joker coupé partout",
      cancel_joker_cut: "Coupure de joker annulée",
      restore_joker: "Joker remis dans ses ligues",
      exclude_from_ranking: "Exclusion d'un classement",
      dismiss_podium_flag: "Podium gardé tel quel",
      set_pentathlon_answer: "Réponse du pentathlon validée",
      rank_pentathlon: "Classement du pentathlon calculé",
      set_national_selection: "Vraie sélection publiée",
      admin_sign_in: "Connexion admin",
      add_admin: "Admin ajouté",
      remove_admin: "Admin retiré",
      search_email: "Recherche par e-mail",
      export_personal_data: "Export des données (RGPD)",
      sign_out_player: "Joueur déconnecté partout",
    } satisfies Record<AdminActionKind, string>,
    /** The line of a merge of athletes (#3032). */
    merge: {
      title: "Athlètes fusionnés",
      detail: (from: string, into: string) => `${from} dans ${into}`,
      who: (name: string, country: string | null) => (country ? `${name} (${country})` : name),
      lost: "Voir la fiche supprimée",
      hint: "Une fusion ne s'annule pas. Voici de quoi recréer la fiche à la main.",
      name: "Nom",
      country: "Pays",
      gender: "Catégorie",
      birthDate: "Date de naissance",
      disciplines: "Disciplines",
      records: "Records",
      record: (discipline: string, indoor: boolean, kind: "pr" | "sb", mark: string) =>
        `${kind === "pr" ? "PB" : "SB"} au ${discipline}${indoor ? " en salle" : ""} : ${mark}`,
      price: "Prix Manager",
      credits: (n: number) => `${n} cr.`,
      wikidata: "Wikidata",
      worldAthletics: "World Athletics",
    },
    /** The detail of a line without values before and after; null: nothing more to say. */
    size: (kind: AdminActionKind, n: number): string | null => {
      switch (kind) {
        case "review_suggestion":
          return "boîte à idées";
        case "set_season_cutover":
          return "début de saison";
        case "set_club_min_players":
          return "minimum de joueurs des clubs";
        case "set_race_history":
          return "meeting passé ou compte de courses";
        case "lock_event":
          return "verrou avancé";
        case "reopen_event":
          return "verrou repoussé";
        case "set_rule":
        case "set_manager_rules":
        case "set_tolerance":
          return "barème";
        case "moderate_league":
          return "ligue publique";
        case "moderate_player":
          return "compte joueur";
        case "exclude_from_ranking":
          return "classement de saison";
        case "dismiss_podium_flag":
          return "podium à vérifier";
        case "create_discipline":
        case "delete_discipline":
          return "discipline";
        case "rank_pentathlon":
          return "cinq réponses validées";
        case "set_national_selection":
          return "points recalculés";
        case "moderate_club":
          return "club";
        case "edit_athlete":
          return "fiche athlète";
        case "edit_competition":
        case "publish_competition":
          return "compétition";
        case "set_odds":
          return `${n} cotes`;
        case "apply_manager_prices":
          return `${n} prix Manager`;
        case "run_scoring":
        case "run_manager_scoring":
          return playersCount(n);
        case "set_results":
          return `${n} ${n <= 1 ? "ligne" : "lignes"}`;
        case "set_start_list":
        case "set_performances":
          return athletesCount(n);
        default:
          return null;
      }
    },
    /** The name of a value that changed (its path when there is none). */
    field: {
      budget: "budget",
      discipline: "discipline",
      teamSize: "taille d'équipe",
      competitions: "compétitions",
      excluded: "comptes exclus",
      program_events: "épreuves créées depuis le PDF",
      announced_on: "date de l'annonce",
      next_on: "prochaine annonce",
      suspension: "suspension",
      warnings: "avertissements",
      pseudo: "pseudo",
      league: "ligue",
      league_admin: "admin de la ligue",
      official_league: "ligue officielle",
      reports: "signalements",
      hidden: "message du fil",
    } as Record<string, string>,
    /** How long the suspension of a player lasts (#2380), by its code in the log. */
    suspension: {
      "7_days": "7 jours",
      "30_days": "30 jours",
      for_good: "sans fin",
    } as Record<string, string>,
    /** Who a publication of the real selection brought in or took out (#2343). */
    selected: (names: string[], more: number) =>
      `${athletesCount(names.length + more)} en plus : ${names.join(", ")}${more > 0 ? ` +${more}` : ""}`,
    unselected: (names: string[], more: number) =>
      `${athletesCount(names.length + more)} en moins : ${names.join(", ")}${more > 0 ? ` +${more}` : ""}`,
    /** A right answer of the pentathlon (#2340), by the number of its question. */
    pentathlonAnswer: (n: string) => `question ${n}`,
    /** A rule of a discipline (#1320). */
    disciplineRule: (discipline: string, rule: string) => {
      const names: Record<string, string> = {
        tolerance: "tolérance",
        chrono_margin: "marge Chrono",
        mark_min: "borne basse",
        mark_max: "borne haute",
      };
      return `${discipline}, ${names[rule] ?? rule}`;
    },
    change: (field: string, before: string, after: string) => `${field} de ${before} à ${after}`,
    changed: (field: string) => `${field} modifié`,
    more: (n: number) => `+${n}`,
    yes: "actif",
    no: "retiré",
    /** A reaction or a message of a feed (#1925). */
    hidden: "masqué",
    shown: "visible",
    none: "rien",
    /** The ready reasons, by code: an exclusion from a ranking (#1316), a joker stopped (#2378); others are shown as written. */
    reasons: {
      multi_account: "multi-compte",
      copied_predictions: "pronos copiés",
      // A cancelled event (#2302).
      weather: "orage ou météo",
      no_finisher: "aucun classé",
      withdrawn: "retirée du programme",
      // The stop of a joker (#2378).
      bug: "bug dans le calcul",
      too_strong: "trop fort",
      other: "autre",
    } as Record<string, string>,
    reason: (reason: string) => `motif : ${messages.adminLog.reasons[reason] ?? reason}`,
    by: (pseudo: string | null) => pseudo ?? "Compte supprimé",
    security: "Action de sécurité",
    undoes: "Annulation",
    undone: "Annulée",
    undo: "Annuler",
    undoing: "Annulation en cours…",
    undoOne: (action: string, at: string) => `Annuler : ${action}, ${at}`,
    undoDone: "Action annulée. L'annulation est la première ligne de l'historique.",
    undoOutcome: {
      not_admin: "Seul un admin peut annuler une action.",
      unknown: "Cette ligne n'existe pas.",
      not_reversible: "Cette action ne peut pas être annulée.",
      already_undone: "Cette action est déjà annulée.",
      changed: "La valeur a changé depuis : annule d'abord l'action la plus récente.",
    },
  },

  import: {
    title: "Importer une liste",
    link: "Importer une liste (CSV)",
    paste: "Colle la liste de départ",
    placeholder: "Nom;Pays;SB\nRICHARDSON Sha'Carri;USA;10.71",
    hint: "Une ligne par athlète. Virgules, points-virgules ou tabulations ; colonnes nom (et prénom), pays et SB dans n'importe quel ordre (SB et PB facultatifs, « - » = pas de marque). Une ligne de titre est ignorée.",
    analyse: "Analyser",
    errors: {
      CSV_EMPTY: "Rien à importer : colle au moins une ligne.",
      CSV_NO_NAME: "Aucune colonne de noms trouvée. Ajoute une ligne d'en-tête « Nom ».",
    },
    summary: (matched: number, ambiguous: number, created: number) =>
      `${matched} ${matched <= 1 ? "reconnu" : "reconnus"} · ${ambiguous} à confirmer · ${created} ${created <= 1 ? "nouveau" : "nouveaux"}`,
    report: "Rapport d'import",
    status: { matched: "Reconnu", ambiguous: "À confirmer", new: "Nouveau" },
    choose: "Quel athlète ?",
    skip: "Ne pas importer",
    other: "Non, un autre : le créer",
    create: "Créer cet athlète",
    country: "Pays",
    /** The marks read from the paste; only the SB is written, after the admin applies. */
    marks: (sb: string | null, pb: string | null) =>
      [sb && `SB ${sb}`, pb && `PB ${pb}`].filter(Boolean).join(" · "),
    apply: (n: number) => `Appliquer (${n} ${n <= 1 ? "athlète" : "athlètes"})`,
    applying: "Import…",
  },
  offline: {
    title: "Pas de réseau",
    body: "Cette page n'est pas disponible hors ligne. Reviens quand le réseau revient.",
    retry: "Réessayer",
  },
  /** The Athletes view of the « Compétitions » tab (#1345). No emoji, no « · ». */
  athletes: {
    title: "Athlètes",
    searchLabel: "Chercher un athlète",
    sortLabel: "Trier par",
    sorts: {
      price: "Cote Manager",
      pb: "PB",
      sb: "SB",
      participation: "Participation",
      name: "Nom",
    },
    filters: "Filtres",
    filtersCount: (n: number) => `Filtres, ${n} ${n > 1 ? "actifs" : "actif"}`,
    clearFilters: "Tout retirer",
    groups: {
      family: "Famille",
      sex: "Sexe",
      country: "Pays",
      level: (season: string) => `Niveau couru en ${season}`,
      more: "Plus",
    },
    sexes: { F: "Femmes", M: "Hommes" },
    countries: { france: "France", others: "Autres pays" },
    regular: "Participation de 50 % ou plus",
    cheap: "Cote de 10 cr. ou moins",
    seeAthletes: "Voir les athlètes",
    countWord: (n: number) => (n > 1 ? "athlètes" : "athlète"),
    reference: (season: string) => `saison de référence ${season}`,
    more: (n: number) => `Voir ${n} athlètes de plus`,
    emptyTitle: "Personne à ce nom",
    empty: (query: string, filtered: boolean) =>
      query
        ? `Aucun athlète ne correspond à « ${query} »${filtered ? " avec ces filtres" : ""}. Vérifie l'orthographe.`
        : "Aucun athlète ne correspond à ces filtres.",
    emptyNoQueryTitle: "Personne avec ces filtres",
    clearSearch: "Effacer la recherche",
    removeFilters: "Retirer les filtres",
    unavailable:
      "La liste des athlètes n'est pas disponible pour le moment. Réessaie dans un instant.",
    loading: "Chargement des athlètes…",
  },
  /** One legend for PB and SB, shown once per screen where they first appear (#1972). */
  markLegend: "PB : record perso. SB : meilleure marque de la saison.",
  /** One athlete of a list (the Athletes view, later the mercato, #1266). */
  athleteRow: {
    pb: "PB",
    sb: "SB",
    pbAria: (mark: string) => `record perso ${mark}`,
    sbAria: (mark: string) => `meilleure marque de la saison ${mark}`,
    notYet: "pas encore",
    price: (n: number) => `${n}\u00a0cr.`,
    rate: (n: number) => `${n}\u00a0%`,
    rateOf: {
      all: "participation",
      diamond_league: "Ligue de diamant",
      championship: "Championnats",
      tour_gold: "Tour Gold",
      france_elite: "France Élite",
    },
    noRate: "participation inconnue",
    regular: (sex: "F" | "M" | "X") => (sex === "F" ? "Régulière" : "Régulier"),
    label: (input: {
      country: string;
      name: string;
      event: string;
      price: number;
      rate: number | null;
      level: string;
      season: string;
      pb: string | null;
      sb: string | null;
    }) =>
      `${input.country}, ${input.name}, ${input.event}, ${
        input.pb ? `record perso ${input.pb}, ` : ""
      }${input.sb ? `meilleure marque de la saison ${input.sb}, ` : ""}cote ${input.price} crédits, ${
        input.rate === null
          ? "participation inconnue"
          : `participation ${input.level} ${input.rate} % en ${input.season}`
      }`,
  },
  athlete: {
    pr: "PB",
    sb: "SB",
    profileOf: (name: string) => `Fiche de ${name}`,
    /** The back link says where it leads (#679, #699, mockup of 19 Dec. 2026). */
    backTo: {
      podium: { label: "Mon podium", aria: "Retour à mon podium" },
      mercato: { label: "Mercato", aria: "Retour au mercato" },
      athletes: { label: "Athlètes", aria: "Retour aux athlètes" },
      competitions: { label: "Compétitions", aria: "Retour aux compétitions" },
    },
    hero: "Athlète",
    priceUnit: "cr.",
    priceCaption: "cote Manager",
    priceLabel: (n: number) => `Cote Manager : ${n} crédits`,
    record: "PB",
    season: "SB",
    /** Title of a tile and header of the other disciplines: « SB 2026 » (#1968). */
    seasonTitle: (season: number) => `SB ${season}`,
    outdoor: "Plein air",
    indoor: "Salle",
    /** The one legend under the tiles, shared with #1972. */
    legend: (season: number) => `PB : record perso. SB : meilleure marque de la saison ${season}.`,
    pbAria: (surface: "outdoor" | "indoor", mark: string) =>
      `record perso ${surface === "indoor" ? "salle" : "plein air"} : ${mark}`,
    sbAria: (surface: "outdoor" | "indoor", season: number, mark: string) =>
      `meilleure marque de la saison ${season} ${surface === "indoor" ? "salle" : "plein air"} : ${mark}`,
    notYet: "pas encore",
    noRecord: "Aucune marque enregistrée",
    noSeason: "Pas encore couru cette saison",
    sources: {
      wikidata: "Source : Wikidata",
      world_athletics: "Source : World Athletics",
      admin: "Source : saisie de l'équipe",
      results: "Source : résultats du jeu",
      start_list: "Source : liste de départ",
    },
    others: "Ses autres épreuves",
    participation: "Sa participation",
    seasonTabs: "Saison",
    levels: {
      diamond_league: "Ligue de diamant",
      championship: "Championnats",
      tour_gold: "Tour Gold",
      france_elite: "France Élite",
    },
    ofTotal: (n: number, of: number) => `${n} sur ${of}`,
    allCompetitions: "Toutes compétitions",
    races: (n: number, of: number) => `${n} ${n > 1 ? "courses" : "course"} sur ${of}`,
    explain: (event: string) =>
      `Ses courses divisées par les compétitions de chaque type où le ${event} était au programme.`,
    currentNote: (n: number) =>
      `Saison en cours : ${n} ${n > 1 ? "compétitions jouées" : "compétition jouée"}. Elle ne compte pas encore dans la cote.`,
    seasonEmpty: "Aucune compétition classée connue sur cette saison.",
    noRaces:
      "Aucune course connue sur les quatre dernières saisons. Les courses s'ajoutent dès qu'un résultat est saisi.",
    price: "Sa cote Manager",
    priceExplain:
      "Elle tient compte de son niveau et de sa participation aux courses des trois saisons passées. Elle change seulement quand l'équipe met les cotes à jour.",
    factors: { level: "Niveau", participation: "Participation" },
    levelWord: {
      top: "Très haut",
      high: "Haut",
      good: "Bon",
      fair: "Correct",
      unknown: "Inconnu",
    },
    participationIn: (rate: number, season: string) => `${rate} % en ${season}`,
    noParticipation: "aucune course connue",
    wikipedia: "Sa page Wikipédia",
    wikipediaLabel: (name: string) => `Wikipédia : ${name} (nouvel onglet)`,
    unavailableTitle: "Fiche indisponible",
    unavailable: "La fiche athlète n'a pas pu être chargée. Réessaie.",
    retry: "Réessayer",
    loading: "Chargement de la fiche…",
  },
  rounds: {
    previous: (n: number) => `Perfs des tours précédents (${n})`,
    label: (round: "series" | "quarter" | "semi" | "final", n: number) =>
      ({ series: `Série ${n}`, quarter: `Quart ${n}`, semi: `Demi-finale ${n}`, final: "Finale" })[
        round
      ],
    name: { series: "Série", quarter: "Quart de finale", semi: "Demi-finale", final: "Finale" },
    noResult: "Pas encore de résultat.",
    promote: "Qualifier pour le tour suivant",
    promoteTop: "Nombre de qualifiés",
    /** An athlete the admin took off that list stays off (#3169). */
    promoted:
      "✓ Qualifiés ajoutés à la liste de départ du tour suivant. Un athlète que tu en as retiré n'y revient pas : remets-le depuis cette liste.",
    /** A round already qualified, on a first result or a correction (#3169, #3192). */
    checkNextList:
      "Vérifie la liste de départ du tour suivant : des athlètes de ce tour y sont déjà, et ce résultat ne la change pas.",
    openNextList: "Voir la liste de départ du tour suivant",
    previousLinks: "Tours précédents",
    /** « Demi-finale 2, sans résultat ». */
    withoutResult: (label: string) => `${label}, sans résultat`,
    /** The rounds a final still waits for (#3048). */
    finalClosed: (n: number) =>
      `Les pronos restent fermés : il manque le résultat ${n === 1 ? "d'un tour" : `de ${n} tours`}.`,
    /** Where a heat or a semi-final leads (#3048). */
    next: "Tour suivant",
    /** « Demi-finale 2, mer. 10 juin 20:35 ». */
    at: (label: string, when: string) => `${label}, ${when}`,
    nextNone: "Pas encore de tour suivant : ajoute la demi-finale ou la finale à la compétition.",
    nextToChoose: "À choisir pour qualifier les athlètes de ce tour.",
    nextPick: "Choisir le tour suivant",
    nextSubmit: "Enregistrer le tour suivant",
    promoteAfterChoice: "Pour qualifier les premiers, choisis d'abord le tour suivant, plus haut.",
  },
  /** The league jokers (#1090): their names and what they do, one way of saying each. */
  /** The jokers of the Manager leagues (#1091). */
  /** The objects of the game direction (#1456): bib, singlet, joker card. No emoji. */
  game: {
    podium: "Podium",
    bib: (n: string) => `Dossard ${n}`,
    bibUnknown: "Dossard sans numéro",
    bibLoading: "Chargement du dossard…",
    singletLoading: "Chargement du débardeur…",
    /** The player figure (#2580): its name for screen readers. */
    figure: (animal: string, n: number, accessory: string | null) =>
      `${animal} en maillot, dossard ${n}${accessory ? `, ${accessory}` : ""}`,
    figureShirt: (pattern: string) => `Maillot ${pattern}`,
    figureLoading: "Chargement de l'athlète…",
    figurePatterns: { plain: "uni", band: "à bande", diag: "à écharpe", side: "à côtés" },
    figureAccessories: {
      headband: "avec bandeau",
      glasses: "avec lunettes",
      laurel: "avec laurier",
    },
    jokerBanner: "Joker",
    jokerCount: (n: number, total: number) => `${n}/${total}`,
    jokerLabel: (name: string, n: number, total: number) => `${name}, joker ${n} sur ${total}`,
    jokerPlayed: "Joué",
    jokerLoading: "Chargement du joker…",
  },
  /** A hand of joker cards (#1121), predictions and Manager. */
  jokerHand: {
    title: "Ta main",
    count: (n: number) =>
      n === 0 ? "Plus de cartes en main" : n === 1 ? "1 carte en main" : `${n} cartes en main`,
    /** The hand of the game direction: no emoji. */
    hintGame: "Touche une carte pour la poser, touche-la encore pour la reprendre.",
    placed: (name: string) => `${name} posé !`,
    played: "Joué",
    sending: "Envoi en cours…",
    isNew: "NEW",
  },
  managerJokers: {
    name: MANAGER_JOKER_NAMES,
    /** The whole rule of each card, with the values in force (#2377). */
    explain: (v: JokerValues) => ({
      captain: `Un titulaire voit ses points ${times(v.captain)} (tables et bonus). S'il est remplacé, son remplaçant n'en profite pas.`,
      false_start: `Vise à l'aveugle un athlète de l'équipe adverse : s'il marque pour l'adversaire cette journée, il perd ${v.false_start} % de ses points. Sinon, le joker est perdu.`,
      extended_bench: "Un titulaire de plus, de n'importe quelle famille, compte cette journée.",
      coaching:
        "Après le verrou, une seule fois : remplace un titulaire dont l'épreuve n'a pas commencé par un athlète non aligné de la même famille.",
      home_advantage: `+ ${v.home_advantage} % du total de la journée. À domicile seulement.`,
      personal_best: `Un titulaire bat son record perso dans son épreuve : ses points ${times(v.personal_best)}. Record égalé : rien. Le record est celui de sa fiche, figé avec la carte.`,
      scout:
        "Avant le verrou, vois l'alignement de ton adversaire : ses titulaires par famille et s'il a posé un capitaine. Pas ses autres jokers. Il est prévenu, et peut encore tout changer.",
      express_transfer:
        "Hors mercato, échange un athlète de ton équipe contre un athlète libre : tu récupères son prix d'achat, tu paies le prix du nouveau. Pas pendant une confrontation en cours.",
    }),
    /** On the lineup of a matchday. */
    title: "Ta carte de la journée",
    /** The hand above the matchday card. */
    handCount: (n: number) =>
      n === 0 ? "Plus de cartes en main" : n === 1 ? "1 carte en main" : `${n} cartes en main`,
    handHint: "Touche une carte pour la poser, touche-la encore pour la reprendre.",
    placed: (name: string) => `${name} posé !`,
    sending: "Envoi en cours…",
    hint: "Une carte par confrontation, chacune une fois dans la saison. Ton adversaire la découvre au verrou, avec ton équipe.",
    bonusDay: "Journée bonus : pas de confrontation, donc pas de carte.",
    /** « Avantage terrain » away from home: the card cannot be played. */
    away: "Extérieur",
    target: {
      captain: "Qui porte le brassard ?",
      false_start: (opponent: string) => `Qui tu vises chez ${opponent} ? (à l'aveugle)`,
      extended_bench: "Qui monte titulaire en plus ?",
      personal_best: "Record perso : qui va casser son chrono ?",
    },
    /** « Record perso »: a starter and their record, or none known (the chip is greyed). */
    recordChip: (athlete: string, mark: string | null) =>
      mark ? `${athlete} — record : ${mark}` : `${athlete} — pas de record connu`,
    recordUnit: { time: "s", distance: "m", points: "pts" },
    recordDone: (athlete: string, factor: number) =>
      `Record perso sur ${athlete} : record battu = points ${times(factor)}.`,
    recordKeep:
      "Le record est celui de son épreuve sur ta feuille : si tu la changes, repose la carte.",
    targetDone: (joker: string, athlete: string) =>
      `${joker} sur ${athlete}. Enregistré avec ton alignement.`,
    opponentName: "ton adversaire",
    noTarget: "Aucun athlète possible pour cette carte.",
    coachingWaits: "Elle se déclenche après le verrou : tu choisiras alors qui sort et qui entre.",
    /** After the lock: both cards face up. */
    revealed: "Verrou passé, cartes révélées",
    you: "Toi",
    them: "Adversaire",
    noCard: "Pas de carte",
    revealTaunt: (mine: boolean, theirs: boolean) =>
      mine && theirs
        ? "Carte contre carte : que le meilleur gagne."
        : mine
          ? "Ton adversaire part les mains vides. Profite."
          : theirs
            ? "Il a sorti une carte, pas toi. À toi de courir plus vite."
            : "Personne n'a sorti de carte : à la loyale.",
    coachOut: "1. Qui sort ?",
    coachIn: "2. Qui entre ?",
    coachPickOut: "Choisis d'abord le titulaire qui sort.",
    coachSend: "Faire entrer",
    coachSending: "En cours…",
    coachDone: (inName: string, outName: string) => `${inName} remplace ${outName}`,
    coachNone: "Aucun athlète non aligné de la même famille.",
    /** « Scout » (#1249): put down before the lock, it stays. */
    scoutWarn:
      "Une fois lancé, le Scout reste sur cette journée : pas d'autre carte. Ton adversaire est prévenu tout de suite.",
    scoutSend: "Lancer le Scout",
    scoutSending: "Espionnage en cours…",
    scoutTitle: (opponent: string) => `L'alignement de ${opponent}, à l'instant`,
    scoutCount: (count: number) => `${count} titulaire${count > 1 ? "s" : ""}`,
    scoutNoLineup: "Pas encore d'alignement validé chez lui. Repasse plus tard.",
    scoutCaptain: (down: boolean) => (down ? "Capitaine posé" : "Pas de capitaine posé"),
    scoutNow: "C'est l'état à l'instant : il peut encore tout changer jusqu'au verrou.",
    familyName: {
      sprint: "Sprint",
      distance: "Demi-fond",
      field: "Concours",
      jumps: "Sauts",
      throws: "Lancers",
    },
    /** « Transfert express » on the hand of a matchday: played from the team page. */
    transferElsewhere: "Mon équipe",
    transferLink: "Ton Transfert express se joue depuis Mon équipe",
    /** In « Mes points » and the head-to-head: what each joker did. */
    effectsTitle: "Jokers",
    effect: (joker: string, by: "me" | "opponent", athlete: string | null) =>
      `${by === "me" ? joker : `${joker} de l'adversaire`}${athlete ? ` sur ${athlete}` : ""}`,
    effectPoints: (points: number) => (points > 0 ? `+${pts(points)}` : pts(points)),
    duelLine: (pseudo: string, joker: string, athlete: string | null) =>
      `${pseudo} : ${joker}${athlete ? ` sur ${athlete}` : ""}`,
    noEffect: "sans effet",
    brought: (points: number) => `${pts(points)} apportés`,
    inTotal: (points: number) =>
      `Jokers : ${points > 0 ? "+" : ""}${pts(points)}, compris dans le total.`,
    /** #2212: each card's effect in one sentence, readable at 320 px (boards/2043/choix). */
    sentence: (v: JokerValues) => ({
      captain: `Les points d'un titulaire comptent ${times(v.captain)}.`,
      false_start: `Vise un athlète adverse à l'aveugle : il perd ${v.false_start} % de ses points.`,
      extended_bench: "Un titulaire de plus compte cette journée.",
      coaching: "Après le verrou, change un titulaire qui n'a pas encore concouru.",
      home_advantage: `À domicile, + ${v.home_advantage} % sur ta journée.`,
      personal_best: `Un titulaire bat son record : ses points comptent ${times(v.personal_best)}.`,
      scout: "Avant le verrou, vois l'alignement de ton adversaire. Il est prévenu.",
      express_transfer: "Échange un de tes athlètes contre un athlète libre.",
    }),
    /** #2212: the creator of a Manager league picks 5 cards, a selection proposed. */
    choose: {
      until: "Tu pourras changer les cartes jusqu'à l'ouverture du mercato.",
      reset: "Remettre la sélection proposée",
    },
    /** #2212: before « Rejoindre la ligue », the jokers of the league behind the code. */
    invite: {
      title: (count: number) => `Ses ${count} joker${count > 1 ? "s" : ""}`,
      note: "Un seul joker par confrontation, chacun une fois dans la saison.",
    },
    /** #2212: the creator changes the cards until the mercato opens. */
    edit: {
      link: "Changer les jokers",
      note: "Modifiable jusqu'à l'ouverture du mercato. Tous les joueurs gardent les mêmes cartes.",
    },
  },
  /** « Transfert express » on the team page (#1249). */
  expressTransfer: {
    rowTitle: "Transfert express, 1 par saison",
    rowHint: "Échange un athlète contre un athlète libre de la ligue.",
    rowUsed: "Joué cette saison.",
    sheetTitle: "Transfert express",
    hint: "un par saison, il te reste 1 transfert",
    closed:
      "Pas de transfert pendant une confrontation en cours : reviens une fois ses résultats tombés.",
    slotOut: "1. tu libères",
    slotIn: "2. tu signes",
    slotEmpty: "à choisir",
    teamTitle: (count: number) => `ton équipe, ${count} athlètes`,
    freeTitle: (count: number) => `libres dans la ligue, ${count}`,
    budget: "budget",
    filterLabel: "Filtrer par famille",
    allFamilies: "Tous",
    families: {
      sprint: "Sprint",
      hurdles: "Haies",
      middle: "Demi-fond",
      long: "Fond",
      horizontal_jumps: "Sauts en longueur",
      vertical_jumps: "Sauts en hauteur",
      throws: "Lancers",
      combined: "Épreuves combinées",
      relay: "Relais",
    },
    noneFree: "Aucun athlète libre de la même famille.",
    tooExpensive: "trop cher",
    breaksTeam: "équipe incomplète",
    price: (price: number) => `${price} cr.`,
    athleteLine: (event: string, country: string) => [event, country].filter(Boolean).join(", "),
    helpOut: "Choisis l'athlète que tu libères.",
    helpIn: (name: string) => `Choisis qui tu signes à la place de ${name}.`,
    helpReady: (out: string, inName: string, spent: number, budget: number) =>
      `${inName} remplace ${out}. Budget après : ${spent} cr. sur ${budget}.`,
    sign: "Signer le transfert",
    signing: "Signature en cours…",
    signed: "Signé",
    signedText: (inName: string, outName: string) =>
      `${inName} rejoint ton équipe à la place de ${outName}.`,
    signedNote: "C'était ton transfert de la saison.",
    backToTeam: "Voir mon équipe",
    done: (name: string) => `${name} signe chez toi ! Plus de Transfert express cette saison.`,
    used: (inName: string, outName: string) =>
      `Transfert express joué : ${inName} a remplacé ${outName}. Plus de Transfert express cette saison.`,
  },
  leagueJokers: {
    name: LEAGUE_JOKER_NAMES,
    /** The whole rule of each card, with the values in force (#1311). */
    explain: (v: JokerValues) => ({
      double: `Les points de l'épreuve ${times(v.double)}. Rien que ça.`,
      all_or_nothing: `Podium parfait : points ${times(v.all_or_nothing)}. Sinon, la gamelle : 0.`,
      safety_net:
        "Un athlète sur le podium mais à la mauvaise place compte comme bien placé (le bonus podium parfait reste pour un vrai podium parfait). Le parachute des frileux.",
      spy: "Avant le verrouillage, montre la tendance des pronos de la ligue sur l'épreuve. Sans effet sur les points, et grillé dès qu'il sort.",
      outsider: `Les points de cote de « Autre athlète » ${times(v.outsider)}. Pour ceux qui flairent le coup.`,
      sabotage: `Choisis un joueur de la ligue : il perd ${v.sabotage} % de ses points de l'épreuve. Un seul Sabotage par joueur et par épreuve : le premier posé compte, les suivants reviennent dans la main. Si tu quittes la ligue avant le verrou, ta carte est annulée.`,
      mirror: `Tu prends les points du leader de la ligue au verrou${extra(v.mirror)}. Ton podium ne compte pas. Seulement hors du top 3.`,
      chrono: `Donne le temps ou la marque du vainqueur : dans la marge, + ${v.chrono} points. Sinon, rien de perdu. Sans marque saisie dans les résultats, la carte revient dans la main.`,
      cocorico: `Les points « bonne place » de chaque athlète français bien placé sur ton podium ${times(v.cocorico)}. Grisé sans Français engagé et aux championnats nationaux.`,
    }),
    /** The block of the league page and the event page. */
    title: "Mes jokers",
    used: "Joués",
    noneUsed: "Aucun joker joué pour l'instant.",
    usedOn: (event: string) => `sur ${event}`,
    /** The jokers of a league being created, read only. */
    createTitle: "Les jokers de la ligue",
    /** #2043: each card's effect in one sentence, readable at 320 px. */
    effect: (v: JokerValues) => ({
      double: `Points de l'épreuve ${times(v.double)}.`,
      all_or_nothing: `Podium parfait : points ${times(v.all_or_nothing)}. Sinon, zéro.`,
      safety_net: "Bon athlète, mauvaise place : il compte comme bien placé.",
      spy: "Avant le verrou, tu vois l'athlète le plus choisi par la ligue à chaque place.",
      outsider: `Les points de cote de « Autre athlète » ${times(v.outsider)}.`,
      sabotage: `Vise un joueur : il perd ${v.sabotage} % de ses points de l'épreuve.`,
      mirror: `Prends les points du leader${extra(v.mirror)}. Seulement hors du top 3.`,
      chrono: `Trouve la marque du vainqueur, à peu de chose près : + ${v.chrono} points.`,
      cocorico: `Points « bonne place » de chaque Français bien placé ${times(v.cocorico)}.`,
    }),
    /** #2043: the creator picks 5 cards; two ready-made sets. */
    choose: {
      text: (size: number) =>
        size > 1
          ? `Choisis ${size} cartes. Chaque joueur reçoit les mêmes, à jouer une fois chacune.`
          : "Choisis 1 carte. Chaque joueur reçoit la même, à jouer une fois.",
      /** #2549: the admin turned every joker off. */
      none: "Aucun joker n'est proposé en ce moment : la ligue se joue sans carte.",
      publicText:
        "Une ligue publique se joue toujours avec ces jokers, pour que ce soit simple entre inconnus.",
      sets: "Sélections toutes prêtes",
      setName: { classic: "Classique", chaos: "Chaos" },
      setHint: { classic: "Chacun joue pour soi.", chaos: "On peut gêner les autres." },
      hand: "Les cartes choisies",
      open: "Voir et changer les cartes",
      close: "Replier les cartes",
      count: (n: number, size: number) => `${n} carte${n > 1 ? "s" : ""} sur ${size}`,
      full: "Tes 5 places sont prises : retire d'abord une carte.",
      excess: (n: number) => `Garde 5 cartes : retires-en ${n}`,
      missing: (n: number) => `Choisis encore ${n} carte${n > 1 ? "s" : ""}`,
      until: "Tu pourras changer les cartes jusqu'au premier verrou de la ligue.",
      leagueOnly: "Les jokers ne comptent que dans la ligue.",
      /** #2043: a joker the admin turned on less than 30 days ago. */
      fresh: "Nouveau",
    },
    /** #2043: before « Rejoindre la ligue », the jokers of the league behind the code. */
    invite: {
      title: (set: string | null, count: number) =>
        `${set ? `Ligue ${set}, ` : ""}${count} joker${count > 1 ? "s" : ""}`,
      note: "Un seul joker par épreuve. Ils comptent dans la ligue, jamais au classement général.",
    },
    /** #2043: the creator changes the cards until the first lock; the members see them. */
    edit: {
      link: "Changer les jokers",
      title: "Changer les jokers",
      note: "Modifiable jusqu'au premier verrou de la ligue. Si un joueur avait posé une carte que tu retires, elle quitte son podium, qui ne bouge pas. Tous les joueurs seront prévenus.",
      save: "Enregistrer",
      saving: "Enregistrement…",
      frozen: "Une épreuve de la ligue est verrouillée : ses jokers ne changent plus.",
    },
    /**
     * #2043: the creator of a league not started yet, when the admin turned a joker on. It never
     * joins the league by itself; saving the cards, changed or not, hides this notice.
     */
    offer: {
      title: (names: string[]) =>
        names.length > 1 ? `Nouveaux jokers : ${names.join(", ")}` : `Nouveau joker : ${names[0]}`,
      text: "Ta ligue n'a pas commencé : tu peux échanger une carte, ou garder les tiennes en enregistrant.",
      link: "Voir les cartes",
    },
    /** On the event page, in the card of a league. */
    spySpent: "Espion joué : il reste sur cette épreuve.",
    spyAsk: "Tu jettes un œil aux pronos de la ligue ? L'Espion est grillé dès qu'il sort.",
    spyGo: "Espionner",
    spyLater: "Pas maintenant",
    spyTitle: (league: string) => `Tendance dans ${league}`,
    /**
     * #1518: the trend is the one taken when the spy was played, never refreshed. #1643: the most
     * picked athlete only, no count; a place with a tie stays empty.
     */
    spyFrozen:
      "L'athlète le plus choisi par la ligue à chaque place, sans les chiffres, au moment où tu as joué l'Espion. Une place à égalité n'apparaît pas.",
    spyEmpty:
      "Aucun athlète ne se détachait à une place quand tu as joué l'Espion : rien à montrer.",
    /** « Sabotage » (#1247): the panel under the hand, then the card put down. */
    sabotageAsk: (percent: number) =>
      `Qui tu sabotes ? Il perdra ${percent} % de ses points de l'épreuve.`,
    sabotageDrop: "Laisser tomber",
    sabotageTarget: (pseudo: string) => `Saboter ${pseudo}`,
    sabotagePlaced: (pseudo: string, percent: number) =>
      `${pseudo} perdra ${percent} % de ses points sur cette épreuve. Il le saura après le verrou`,
    /** « Miroir » (#1247). */
    mirrorPlaced: (leader: string, bonus: number) =>
      `Tu prendras les points de ${leader} sur cette épreuve${extra(bonus)}. Ton podium ne compte pas.`,
    mirrorPlacedNoLeader: (bonus: number) =>
      `Tu prendras les points du leader au verrou sur cette épreuve${extra(bonus)}. Ton podium ne compte pas.`,
    mirrorTop: "Top 3",
    mirrorTopHelp:
      "Le Miroir est fait pour remonter, pas pour creuser l'écart : il se joue hors du top 3.",
    /** « Chrono » (#1248): the panel under the hand, then the card put down. */
    chronoAsk: (margin: string) => `Le chrono du vainqueur ? (à ±${margin} près)`,
    chronoLabel: "Marque du vainqueur",
    chronoGo: "Poser",
    chronoPlaced: (mark: string, margin: string, bonus: number) =>
      `Vainqueur en ${mark} ? À ±${margin} près, + ${bonus} points. Sinon, rien de perdu.`,
    /** The unit shown next to the field, and after a mark or a margin. */
    chronoUnit: { time: "s", distance: "m", points: "pts" },
    /** A margin of « Chrono »: 0,10 s, 1 s, 5 cm, 30 cm, 50 pts. */
    chronoMargin: (margin: number, unit: "time" | "distance" | "points") =>
      unit === "distance"
        ? `${Math.round(margin * 100)} cm`
        : unit === "points"
          ? `${margin} pts`
          : `${Number.isInteger(margin) ? margin : margin.toFixed(2).replace(".", ",")} s`,
    chronoOff: "Indispo",
    /** « Cocorico » (#1248). */
    cocoricoPlaced: (names: string[], feminine: boolean, factor: number) => {
      if (names.length === 0) {
        return "Aucun athlète français sur ton podium : le Cocorico ne rapportera rien de plus.";
      }
      const list =
        names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
      if (names.length === 1) {
        return feminine
          ? `${list} est française : ses points ${times(factor)} si elle est bien placée.`
          : `${list} est français : ses points ${times(factor)} s'il est bien placé.`;
      }
      return feminine
        ? `${list} sont françaises : leurs points ${times(factor)} si elles sont bien placées.`
        : `${list} sont français : leurs points ${times(factor)} s'ils sont bien placés.`;
    },
    cocoricoOff: { national: "National", none: "0 Français" },
    cocoricoOffHelp: {
      national:
        "Pas de Cocorico aux championnats nationaux : tout le monde y est français, ce serait un Double déguisé.",
      none: "Aucun athlète français engagé dans cette épreuve : pas de Cocorico ici.",
    },
    other: "Autre athlète",
    /** Back-office › Jokers. */
    adminTitle: "Jokers",
    adminSubtitle: (season: string) =>
      `Le créateur d'une ligue choisit ses 5 jokers parmi ceux-ci. Chiffres de la saison ${season}.`,
    adminTabsLabel: "Choisis un jeu",
    adminTabs: { predictions: "Pronos", manager: "Manager" },
    adminTurnOff: (name: string) => `Retirer ${name}`,
    adminSaving: "Enregistrement…",
    adminEmpty: "Aucun joker pour ce jeu pour l'instant.",
    /** The jokers to turn on, one at a time, and the ones to choose from with their figures (#1312). */
    adminBoard: {
      offTitle: (n: number) => `${n} à activer`,
      onTitle: (n: number) => `${n} au choix`,
      oneAtATime: "Un seul à la fois, pour voir s'il est trop fort.",
      waitFor: (name: string) => `Attends les chiffres de ${name} avant le prochain.`,
      unknown: "Pas encore dans cette version de l'app.",
      activate: "Activer",
      activateNamed: (name: string) => `Activer ${name}`,
      activating: "Activation en cours…",
      ask: (name: string) => `Activer ${name} ?`,
      joins: "Il rejoint les cartes au choix des nouvelles ligues.",
      leagueCount: leaguesCount,
      toldLeagues: (n: number) =>
        n <= 1
          ? "pas encore commencée : son créateur est prévenu."
          : "pas encore commencées : leur créateur est prévenu.",
      otherLeagues: (n: number) =>
        n <= 1
          ? "commencée ou publique : rien ne change."
          : "commencées ou publiques : rien ne change.",
      notNow: "Pas maintenant",
      done: (name: string) => `${name} est au choix.`,
      told: (n: number) =>
        n === 0
          ? "Aucun créateur à prévenir."
          : n === 1
            ? "Le créateur d'une ligue pas commencée est prévenu."
            : `Les créateurs de ${bigNumber(n)} ligues pas commencées sont prévenus.`,
      undo: "Annuler l'activation",
      undoing: "Annulation en cours…",
      undone: (name: string) => `${name} n'est plus au choix.`,
      leagues: (n: number) => (n === 0 ? "Dans aucune ligue" : `Actif dans ${leaguesCount(n)}`),
      count: bigNumber,
      playedWord: (n: number) => (n <= 1 ? "joué" : "joués"),
      neverPlayed: "Pas encore joué",
      /** « +11,2 », « −6,4 »: the points a joker changed on average. */
      points: signedDecimal,
      pointsUnit: (n: number, onOthers: boolean) =>
        `${ptsUnit(n)}${onOthers ? " chez la cible" : ""}`,
      percent: (share: number) => `${share} %`,
      winners: (share: number) => `${share} % gagnants`,
      winnersWord: "gagnants",
      average: (onOthers: boolean) => (onOthers ? "pts chez la cible" : "pts en moyenne"),
      noPoints: "Sans effet sur les points",
      pointsToCome: "Points à venir",
      noFigure: "À venir",
      rare: (played: number, leagues: number) =>
        played === 0
          ? "Joué dans aucune de ses ligues"
          : `Joué dans ${Math.max(1, Math.round((100 * played) / leagues))} % de ses ligues`,
      legend:
        "Points : ce que le joker change en moyenne quand il est joué. Gagnants : les fois où il a rapporté.",
      /** The page of a joker. */
      back: "Jokers",
      off: "Pas encore au choix.",
      offHelp: "Il s'active depuis la liste, un seul à la fois.",
      toList: "Voir les jokers à activer",
      figures: "Chiffres de la saison",
      value: "Sa valeur",
      inLeagues: "Dans les ligues",
      choice: "Les créateurs le choisissent, ou non : aucune ligue ne le reçoit d'office.",
      removeHelp:
        "Si tu le retires, plus personne ne peut le choisir ni le jouer, même dans les ligues qui l'ont. Les cartes déjà posées restent.",
    },
    /** « Couper partout » (#2378): the emergency stop of a joker, with its reason and its undo. */
    adminCut: {
      stoppedTitle: (n: number) => `${n} ${n === 1 ? "coupé" : "coupés"} partout`,
      stoppedBadge: "Coupé partout",
      /** The link of a stopped joker in the list. */
      open: "Voir",
      openNamed: (name: string) => `Voir ${name}`,
      title: "Couper partout",
      help: "Retire le joker de toutes les ligues, prévient les joueurs et rend les cartes pas encore verrouillées. Les points déjà gagnés ne bougent pas.",
      reasonLabel: "Motif",
      reason: { bug: "Bug dans le calcul", too_strong: "Trop fort", other: "Autre" },
      pickReason: "Choisis un motif pour couper",
      cut: (name: string) => `Couper ${name} partout`,
      cutting: "Coupure en cours…",
      waiting: (leagues: number) =>
        leagues === 0
          ? "Coupure dans quelques secondes."
          : `Coupure dans quelques secondes, dans ${leaguesCount(leagues)}.`,
      willReturn: (cards: number) =>
        cards === 0
          ? "Aucune carte à rendre. L'annonce part avec."
          : cards === 1
            ? "1 carte posée sur une épreuve pas encore verrouillée sera rendue. L'annonce part avec."
            : `${bigNumber(cards)} cartes posées sur des épreuves pas encore verrouillées seront rendues. L'annonce part avec.`,
      cancel: "Annuler la coupure",
      cancelling: "Annulation en cours…",
      cancelled: (name: string) => `Coupure annulée : ${name} reste dans ses ligues.`,
      done: (name: string, cards: number) =>
        `${name} coupé partout. ${
          cards === 0
            ? "Aucune carte à rendre"
            : `${bigNumber(cards)} ${cards === 1 ? "carte rendue" : "cartes rendues"}`
        }, annonce publiée.`,
      why: (reason: string) => `Motif : ${reason}. Noté dans l'Historique.`,
      restore: "Le remettre dans toutes les ligues",
      restoring: "Remise en cours…",
      restored: (name: string) => `${name} est de retour dans ses ligues.`,
      /** What the players read: 60 characters at most, then 120. */
      announcement: {
        title: (name: string) => `Joker retiré : ${name}`,
        subtitle: {
          bug: "Un bug dans son calcul. Ta carte pas encore verrouillée est rendue, les points déjà gagnés restent.",
          too_strong:
            "Il était trop fort. Ta carte pas encore verrouillée est rendue, les points déjà gagnés restent.",
          other:
            "Il quitte les ligues. Ta carte pas encore verrouillée est rendue, les points déjà gagnés restent.",
        },
      },
    },
    /** The value of a joker, set with − and + (#1311, #2377). */
    adminValue: {
      /** « ×2,5 », « 50 % », « + 5 », « + 5 % ». */
      value: jokerValue,
      range: (joker: ValuedJoker, min: number, max: number) =>
        `Valeur, de ${jokerValue(joker, min)} à ${jokerValue(joker, max)}`,
      group: (name: string) => `Valeur du joker ${name}`,
      less: (name: string) => `Baisser la valeur de ${name}`,
      more: (name: string) => `Monter la valeur de ${name}`,
      unchanged: (joker: ValuedJoker, value: number) =>
        `La carte dit « ${jokerCardText(joker, value)} ». Un changement compte pour les compétitions dont le premier verrou est à venir.`,
      changed: (
        joker: ValuedJoker,
        before: number,
        value: number,
        next: { name: string; day: string } | null,
      ) =>
        `Avant ${jokerValue(joker, before)}. La carte dira « ${jokerCardText(joker, value)} » ${
          next ? `dès ${next.name}, le ${dayMonth(next.day)}` : "dès la prochaine compétition"
        }.`,
      example: (joker: ValuedJoker, points: number, before: number) =>
        `${JOKER_EXAMPLES[joker]} : ${pts(points)} au lieu de ${before}.`,
      save: (day: string | null) => (day ? `Enregistrer pour le ${dayMonth(day)}` : "Enregistrer"),
      saving: "Enregistrement…",
      saved: (joker: ValuedJoker, value: number) => `Enregistré : ${jokerValue(joker, value)}.`,
      undo: "Annuler",
    },
  },
  rules: {
    title: "Comment jouer",
    back: "Accueil",
    intro: "Avant chaque finale, choisis la 1re, la 2e et la 3e.",
    introStrong: "Trois taps et c'est joué.",
    /** The example podium: invented athletes. */
    examplePodiumLabel: "Exemple de podium",
    exampleNames: ["Awa", "Nora", "Lena"],
    examplePlace: (exact: number) => `+${exact}`,
    perfectLead: "Podium parfait.",
    perfect: (exact: number, bonus: number) => {
      if (exact === 0) return `${points(bonus)} de bonus.`;
      return `${points(exact)} pour chaque bonne place${bonus > 0 ? `, et ${bonus} de bonus` : ""}.`;
    },
    almostLead: "Presque.",
    almost: "Ton athlète est sur le podium, mais à une autre place.",
    moreTitle: "Pour aller plus loin",
    moreHints: {
      odds: "Un outsider rapporte plus",
      marks: "Devine aussi le temps ou la marque",
      flair: "Tu vois ce que les autres ne voient pas",
      jokers: "Dans les ligues seulement",
      faq: "Forfait, ex æquo, oubli, PB et SB",
    },
    /** The two tabs of the page (#2105): one address each, to send the link. */
    tabsLabel: "Choisis un jeu",
    tabs: { pronos: "Les pronos", manager: "Le Manager" },
    /** « Comment jouer », Manager tab (#2105): every number is read from the rules in force. */
    manager: {
      title: "Comment jouer au Manager",
      intro:
        "Tu es manager d'une équipe d'athlètes. Recrute-les aux enchères, aligne-les avant chaque compétition et affronte un autre manager de ta ligue.",
      stepsTitle: "Trois étapes",
      recruitTitle: "1. Recrute",
      recruit: (budget: number, minTeamSize: number) =>
        `Tu as ${credits(budget)} pour recruter, à des enchères secrètes : personne ne voit les offres des autres. Ton équipe compte au moins ${minTeamSize} athlètes, sans maximum : c'est le budget qui décide.`,
      lineupTitle: "2. Aligne",
      lineup: (starters: number, perFamily: number, bench: number, families: string) =>
        `Avant chaque compétition, place ${starters} titulaires sur le stade : ${perFamily} par famille (${families}). ${
          bench > 0
            ? `Tu ranges aussi ${bench} ${bench <= 1 ? "remplaçant" : "remplaçants"} sur le banc.`
            : "Il n'y a pas de banc : seuls les titulaires jouent."
        }`,
      stadiumLabel: "Le stade, vide",
      duelsTitle: "3. Affronte",
      duels:
        "À chaque journée, ton équipe affronte celle d'un autre manager : victoire 3 points, nul 1, défaite 0.",
      leagueNote:
        "Chaque ligue garde les règles du jour de sa création. Dans une ligue, la feuille « Règles de la ligue » reste la référence.",
      moreTitle: "Pour aller plus loin",
      moreHints: {
        format: "Aller-retour ou aller simple",
        points: "Ce que rapporte un athlète, et les bonus",
        substitutes: "Quand un remplaçant entre (R et T)",
        forgotten: "Oublis et réserve",
      },
      formatTitle: "Le format de la saison",
      formatBody: [
        "Aller-retour : chacun affronte les autres deux fois.",
        "Aller simple : chacun affronte les autres une fois, quand il n'y a pas assez de compétitions pour un aller-retour.",
      ],
      pointsTitle: "Les points d'un athlète",
      substitutesTitle: "Les remplaçants",
      forgottenTitle: "Oublis et réserve",
      createLink: "Créer ou rejoindre une ligue",
      /** From the Manager home and the preview without an account. */
      link: "Comment jouer au Manager ?",
      unavailable:
        "Les règles du Manager ne sont pas disponibles pour le moment. Reviens plus tard.",
    },
    play: "Aller jouer",
    link: "Comment jouer ?",
    helpLabel: "Comment jouer : les règles",
    help: "Règles",
    allRules: "Toutes les règles",
    podiumTitle: "Le podium",
    podium: (exact: number, wrong: number, perfect: number) => {
      const right = `Chaque athlète à la bonne place rapporte ${points(exact)}`;
      const off = `un athlète sur le podium mais à une autre place ${points(wrong)}`;
      return [
        "Choisis le 1er, le 2e et le 3e.",
        exact > 0 && wrong > 0 && `${right}, ${off}.`,
        exact > 0 && wrong === 0 && `${right}.`,
        exact === 0 &&
          wrong > 0 &&
          `Un athlète sur le podium mais à une autre place rapporte ${points(wrong)}.`,
        perfect > 0 && `Les trois dans l'ordre : ${points(perfect)} de bonus.`,
      ]
        .filter(Boolean)
        .join(" ");
    },
    /** Null when a perfect podium is worth nothing. */
    podiumExample: (exact: number, perfect: number) => {
      const total = 3 * exact + perfect;
      if (total === 0) return null;
      const sum = [exact > 0 && `3 × ${exact}`, perfect > 0 && `${perfect}`].filter(Boolean);
      const detail = exact > 0 ? `${sum.join(" + ")} = ` : "";
      return `Exemple : podium parfait = ${detail}${points(total)}.`;
    },
    oddsTitle: "Les cotes",
    odds: (a: number, b: number, c: number) => {
      const rates = [
        a > 0 && `× ${decimal(a)} à la bonne place`,
        b > 0 && `× ${decimal(b)} à une place d'écart`,
        c > 0 && `× ${decimal(c)} à deux places`,
      ].filter(Boolean);
      return `Sur les compétitions avec cotes, tu choisis parmi les athlètes proposés ou « Autre athlète ». En plus du podium, chaque athlète rapporte sa cote ${rates.join(", ")}.`;
    },
    /** `product` is the exact odds × multiplier, rounded to `points` as in the scoring. */
    oddsExample: (odds: string, a: number, product: number, points: number) =>
      `Exemple : une athlète à ${odds} à la bonne place rapporte ${odds} × ${a} = ${
        product === points ? points : `${String(product).replace(".", ",")}, arrondi à ${points}`
      } points en plus.`,
    other:
      "« Autre athlète » est juste quand un athlète qui n'était pas proposé finit à cette place.",
    marksTitle: "Les perfs",
    marks: (exact: number, near: number) => {
      const rates = [
        exact > 0 && `${points(exact)} si tu es dans la tolérance de la discipline`,
        near > 0 &&
          `${points(near)} dans le double${exact > 0 ? "" : " de la tolérance de la discipline"}`,
      ].filter(Boolean);
      return `Tu peux aussi pronostiquer la perf de chacun de tes athlètes : ${rates.join(", ")}. La perf ne compte que si l'athlète finit sur le podium. C'est facultatif.`;
    },
    tolerancesTitle: "Quelques tolérances",
    jokerTitle: "Les jokers de ligue",
    joker:
      "Dans chaque ligue, tu as plusieurs jokers : chacun se joue une seule fois pendant toute la ligue, un seul par épreuve, jusqu'au verrouillage. Ils ne comptent que dans le classement de la ligue, jamais au général.",
    flairTitle: "Le coup de flair",
    flair: (bonus: number, share: number, players: number) =>
      `Tu trouves le vainqueur alors que moins de ${Math.round(share * 100)} % des joueurs l'avaient choisi ? +${points(bonus)}, dès ${players} pronos sur l'épreuve.`,
    lock: "Tu peux changer ton prono jusqu'au départ de l'épreuve. Ensuite il est figé, et tu découvres ceux de tes amis.",
    faqTitle: "Questions fréquentes",
    faq: [
      {
        q: "Un athlète de mon podium ne prend pas le départ ?",
        a: "Il ne rapporte rien. Tant que l'épreuve n'est pas verrouillée, tu peux le remplacer.",
      },
      {
        q: "Deux athlètes finissent ex æquo ?",
        a: "Ils partagent la place : les mettre l'un ou l'autre à cette place compte comme juste.",
      },
      {
        q: "Un ou deux athlètes classés seulement ?",
        a: "Les places attribuées comptent comme d'habitude. La place vide ne rapporte rien, et personne n'a le bonus du podium parfait. Si personne n'est classé, l'épreuve est annulée.",
      },
      {
        q: "J'ai oublié de pronostiquer ?",
        a: "Pas de pénalité : tu ne marques simplement pas de points sur cette épreuve.",
      },
      {
        q: "Que veulent dire PB et SB ?",
        a: "PB : le record personnel de l'athlète dans la discipline. SB : sa meilleure perf de la saison. Ils t'aident à choisir ton podium et tes perfs.",
      },
      {
        q: "Faut-il une ligue pour jouer ?",
        a: "Oui : pour pronostiquer une épreuve, sois dans une ligue qui compte sa compétition (crée-la, rejoins celle d'un ami ou une ligue publique). Tes points comptent aussi au classement général.",
      },
      {
        q: "Je suis dans plusieurs ligues ?",
        a: "Un seul prono par épreuve, compté dans toutes tes ligues et au classement général.",
      },
    ],
  },
  tips: {
    label: "Premier prono : astuces",
    steps: [
      "Touche un athlète : il monte sur la marche en surbrillance, le 1er d'abord.",
      "Touche une marche pour la choisir, ou un athlète placé pour le retirer.",
      "Enregistre, tu peux changer jusqu'au départ. Dans une ligue, tu peux aussi jouer un joker.",
    ],
    count: (index: number, total: number) => `${index} / ${total}`,
    next: "Suivant",
    done: "C'est parti",
    skip: "Passer",
  },
  scale: {
    title: "Barème",
    subtitle:
      "Les points de chaque prono. Un changement s'applique à la compétition suivante, jamais à une compétition déjà verrouillée.",
    groups: { podium: "Podium", bonus: "Coup de flair", odds: "Cotes", marks: "Perfs" },
    rules: {
      exact_slot: "Bon athlète à la bonne place",
      wrong_place: "Sur le podium, mauvaise place",
      perfect_podium: "Bonus podium parfait",
      flair_bonus: "Bonus coup de flair",
      flair_threshold: "Vainqueur choisi par moins de",
      flair_min_players: "Pronos minimum sur l'épreuve",
      odds_exact: "Cote multipliée, bonne place",
      odds_one_off: "Cote multipliée, une place d'écart",
      odds_two_off: "Cote multipliée, deux places d'écart",
      mark_exact: "Perf dans la tolérance",
      mark_near: "Perf dans le double de la tolérance",
    } as Record<string, string>,
    /** A rule inside a sentence: the announcement, « Comment jouer », the history. */
    short: {
      exact_slot: "bonne place",
      wrong_place: "mauvaise place",
      perfect_podium: "podium parfait",
      flair_bonus: "coup de flair",
      flair_threshold: "seuil du coup de flair",
      flair_min_players: "pronos minimum pour le coup de flair",
      odds_exact: "cote à la bonne place",
      odds_one_off: "cote à une place d'écart",
      odds_two_off: "cote à deux places d'écart",
      mark_exact: "perf dans la tolérance",
      mark_near: "perf dans le double de la tolérance",
      joker_double: `joker ${LEAGUE_JOKER_NAMES.double}`,
      joker_all_or_nothing: `joker ${LEAGUE_JOKER_NAMES.all_or_nothing}`,
      joker_outsider: `joker ${LEAGUE_JOKER_NAMES.outsider}`,
      joker_cocorico: `joker ${LEAGUE_JOKER_NAMES.cocorico}`,
      joker_sabotage: `joker ${LEAGUE_JOKER_NAMES.sabotage}`,
      joker_mirror: `joker ${LEAGUE_JOKER_NAMES.mirror}`,
      joker_chrono: `joker ${LEAGUE_JOKER_NAMES.chrono}`,
      joker_captain: `joker ${MANAGER_JOKER_NAMES.captain}`,
      joker_personal_best: `joker ${MANAGER_JOKER_NAMES.personal_best}`,
      joker_false_start: `joker ${MANAGER_JOKER_NAMES.false_start}`,
      joker_home_advantage: `joker ${MANAGER_JOKER_NAMES.home_advantage}`,
    } as Record<string, string>,
    /** A value with its unit: « 3 pts », « 15 % », « ×2 », « 10 ». */
    value: (key: string, value: number) => {
      const joker = valuedJokerOf(key);
      if (joker) return jokerValue(joker, value);
      if (key === "flair_threshold")
        return keepUnits(`${decimal(Math.round(value * 1e4) / 100)} %`);
      if (key === "flair_min_players") return decimal(value);
      if (key.startsWith("odds_")) return `×${decimal(value)}`;
      return keepUnits(`${decimal(value)} ${ptsUnit(value)}`);
    },
    /** The same without « pts », large between − and +. */
    shown: (key: string, value: number) =>
      /^(flair_threshold|odds_)/.test(key) ? messages.scale.value(key, value) : decimal(value),
    /** « 0 à 10 pts », « 5 à 50 % », « 0 à 5 ». */
    range: (key: string, min: number, max: number) =>
      `${messages.scale.shown(key, min).replace(/[×%\s]/g, "")} à ${messages.scale.value(key, max).replace("×", "")}`,
    before: (key: string, before: number, after: number) =>
      `avant ${messages.scale.value(key, before)}${after === 0 ? ", coupé" : ""}`,
    less: (rule: string) => `Baisser : ${rule}`,
    more: (rule: string) => `Augmenter : ${rule}`,
    simulator: {
      title: "Simulateur",
      examples: {
        perfect:
          "Podium parfait sur un 100 m, cotes 2, 3 et 5, coup de flair (un joueur sur 20 y a cru)",
        swapped: "Vainqueur trouvé, les deux autres inversés, cotes 2, 3 et 5",
        twoOff: "Un seul sur le podium, à deux places d'écart, cote 3, perf dans la tolérance",
        nearMark: "Vainqueur trouvé, cote 2, perf dans le double de la tolérance",
      },
      before: "avant",
      after: "après",
      unit: (n: number) => ptsUnit(n),
      idle: "Change une valeur pour voir l'effet.",
      untouched: "Cet exemple n'est pas touché par tes changements.",
      touched: "L'effet sur la dernière compétition s'affiche quand tu vérifies.",
      next: "Changer l'exemple",
    },
    pending: (n: number) =>
      n === 0 ? "Aucun changement" : `${n <= 1 ? "changement" : "changements"} à vérifier`,
    reset: "Tout remettre",
    review: "Vérifier",
    changes: (n: number) => `${n} ${n <= 1 ? "changement" : "changements"}`,
    changesLabel: "Avant et après",
    becomes: "devient",
    replay: {
      title: "Rejoué sur la dernière compétition",
      titleOf: (competition: string) => `Rejoué sur la dernière compétition, ${competition}`,
      loading: "Simulation en cours…",
      changed: (n: number, total: number) =>
        `${n <= 1 ? "prono touché" : "pronos touchés"} sur ${total.toLocaleString("fr-FR")}`,
      count: (n: number) => n.toLocaleString("fr-FR"),
      average: (n: number) => {
        const tenths = Math.round(n * 10) / 10;
        if (tenths === 0) return "0";
        return `${tenths > 0 ? "+" : "−"}${decimal(Math.abs(tenths))}`;
      },
      averageUnit: "pt en moyenne par finale",
      top: (n: number) =>
        n <= 1 ? "place change dans le top 10" : "places changent dans le top 10",
      note: "Simulation seulement : aucun point déjà donné ne bouge.",
      none: "Aucune compétition finie avec des résultats : rien à rejouer pour l'instant.",
      failed: "La simulation n'a pas marché. Tu peux enregistrer quand même, ou recharger la page.",
    },
    when: {
      title: "À partir de quand",
      next: "À la prochaine compétition",
      nextHint: (name: string, day: string) =>
        `${name}, ${day}. Les compétitions en cours gardent l'ancien barème.`,
      noNextHint:
        "Aucune compétition à venir pour l'instant : la prochaine que tu crées prendra ce barème.",
      correct: "Corriger une erreur",
      correctHint: (name: string) =>
        `${name}, en cours : tous ses points sont recalculés. Annonce obligatoire.`,
    },
    /** « samedi 9 janvier », « 9 janvier ». */
    day: (day: string, weekday = true) =>
      new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
        ...(weekday && { weekday: "long" }),
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }),
    notify: {
      label: "Prévenir les joueurs",
      on: "Une annonce et une notification. Le texte est prêt, tu peux le relire.",
      off: "Pas d'annonce. Les règles du jeu affichent quand même le nouveau barème.",
      forced: "Obligatoire pour une correction. Le texte est prêt, tu peux le relire.",
      title: "Titre de l'annonce",
      subtitle: "Texte de l'annonce",
    },
    announcement: {
      nextTitle: "Le barème change",
      correctTitle: "Barème corrigé",
      from: (competition: string | null) =>
        competition ? `À partir de ${competition}` : "À partir de la prochaine compétition",
      underway: "Compétition en cours",
      change: (key: string, value: number) =>
        `${messages.scale.short[key] ?? key} ${messages.scale.value(key, value)}`,
      others: (n: number) => `et ${n} ${n <= 1 ? "autre valeur" : "autres valeurs"}`,
      recomputed: "Points recalculés.",
    },
    reason: "Motif, gardé dans l'Historique",
    reasonDefault: "Erreur dans le barème",
    save: "Enregistrer le barème",
    saveFor: (day: string) => `Enregistrer pour le ${day}`,
    correct: "Corriger et recalculer",
    saving: "Enregistrement en cours…",
    correcting: "Recalcul en cours…",
    savedFor: (competition: string, day: string) =>
      `Le barème change à partir de ${competition}, ${day}.`,
    saved: "Le nouveau barème comptera à la prochaine compétition.",
    corrected: (competition: string) =>
      `Barème corrigé pour ${competition}, tous ses points sont recalculés.`,
    correctedOnly: (competition: string) =>
      `Barème corrigé pour ${competition}, mais ses points n'ont pas pu être recalculés. Ouvre ses réglages et touche « Recalculer tous les points ».`,
    openSettings: "Ouvrir ses réglages",
    logged: "Avant et après sont notés dans l'Historique.",
    undo: "Annuler",
    undoing: "Annulation en cours…",
    undone: "Changement annulé : l'ancien barème est de retour.",
    /** « Comment jouer »: a change already saved, for a competition to come. */
    planned: (
      competition: string | null,
      changes: { key: string; before: number; after: number }[],
    ) =>
      `${messages.scale.announcement.from(competition)} : ${namesFr(
        changes.map(
          (c) =>
            `${messages.scale.announcement.change(c.key, c.after)} au lieu de ${messages.scale.value(c.key, c.before)}`,
        ),
      )}.`,
  },
  managerExpress: {
    title: "Manager express",
    subtitle:
      "Une soirée de Manager sur une compétition, sans ligue ni mercato : choisis les épreuves, retiens les athlètes et fixe leurs prix. Les résultats sont ceux des épreuves.",
    newEvening: "Nouvelle soirée",
    competition: "Compétition",
    create: "Préparer la soirée",
    creating: "Création en cours…",
    noCompetition: "Aucune compétition à venir : crée-la d'abord dans Compétitions.",
    list: "Soirées",
    empty: "Aucune soirée pour l'instant : prépare la première à partir d'une compétition à venir.",
    draft: "Brouillon",
    publishedAt: (lock: string) => `Publiée, verrou le ${managerRunAt(lock)}`,
    open: (competition: string) => `Ouvrir la soirée ${competition}`,
    back: "Manager express",
    /** The way back to the competitions, now that Express is no tab of Manager (#1314). */
    backToCompetitions: "Compétitions",
    prepare: "Préparer une soirée",
    of: (competition: string) => `Manager express, ${competition}`,
    rules: "Règles de la soirée",
    budget: "Crédits par joueur",
    eventCount: (n: number) => `${n} épreuves`,
    eventCountHint: (min: number, max: number) => `Un athlète par épreuve, de ${min} à ${max}`,
    addEvent: "Ajouter",
    addEventLabel: "Ajouter une épreuve",
    removeEvent: "Retirer",
    removeEventLabel: "Retirer la dernière épreuve",
    slot: (n: number) => `Épreuve ${n}`,
    chooseEvent: "Choisir une épreuve",
    family: { sprint: "Sprint", distance: "Demi-fond", field: "Concours" },
    familyHint:
      "Avec 3 épreuves : un sprint, un demi-fond et un concours. Au-delà, choisis librement.",
    /** « 20:15 », Paris time. */
    time: (iso: string) =>
      new Date(iso).toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Paris",
      }),
    eventMeta: (family: string, time: string) => `${family}, ${time}`,
    priced: (n: number) => `${athletesCount(n)} avec un prix`,
    keepHint: (min: number, max: number) =>
      `Retiens de ${min} à ${max} engagés et fixe chaque prix en crédits entiers.`,
    keep: (name: string) => `Retenir ${name}`,
    price: (name: string) => `Prix de ${name} (crédits)`,
    seasonBest: (mark: string) => `SB ${mark}`,
    suggest: "Proposer les prix",
    suggestHint:
      "D'après les cotes de l'épreuve, sinon la SB puis la PB. Tu peux modifier chaque prix.",
    suggested: (n: number) => `${n} prix ${n <= 1 ? "proposé" : "proposés"}.`,
    typedKept: (n: number) => `${n} prix déjà ${n <= 1 ? "saisi, gardé" : "saisis, gardés"}.`,
    replaceTyped: (n: number) => (n <= 1 ? "Le remplacer aussi" : "Les remplacer aussi"),
    withoutMark: (n: number) => `${athletesCount(n)} sans marque : prix à saisir.`,
    noMark: "Sans marque : prix à saisir",
    noEntrant: "Aucun engagé dans cette épreuve : importe d'abord sa liste de départ.",
    check: "Vérification",
    counts: (within: number, over: number, budget: number) =>
      `${teamsCount(within)} ${within <= 1 ? "tient" : "tiennent"} dans ${budget} crédits, ${over} ${over <= 1 ? "est trop chère" : "sont trop chères"}.`,
    ready: "Le choix est ouvert, tu peux publier.",
    missingPrices: (n: number, { min, max }: { min: number; max: number }) =>
      `${n} prix ${n <= 1 ? "manque" : "manquent"} : des crédits entiers, de ${min} à ${max}.`,
    lock: (time: string) =>
      `Verrou à ${time}, au départ de la première épreuve. Après la publication, les règles et les prix ne changent plus.`,
    save: "Enregistrer",
    saving: "Enregistrement en cours…",
    saved: "Enregistré.",
    publish: "Publier la soirée",
    publishing: "Publication en cours…",
    published: (lock: string) =>
      `Soirée publiée, verrou le ${managerRunAt(lock)}. Les règles et les prix ne changent plus.`,
  },
  /** The player's Manager express evening (#2040, boards/2039 views 1 to 5). */
  managerExpressPlay: {
    title: "Manager express",
    back: "Accueil",
    /** The evening's own settings: never a number written here. */
    intro: (competition: string, events: number, budget: number) =>
      `${competition}. Choisis ${athletesCount(events)} pour ${budget} crédits, leurs places te rapportent des points.`,
    lockHint: "avant la première épreuve",
    eventMeta: (time: string) => `${time}, prix en crédits`,
    /** A cancelled event before the lock: it still takes an athlete, who brings nothing. */
    cancelledMeta: `annulée, rapporte ${points(0)}`,
    pick: (name: string, price: number) => `Choisir ${name}, ${price} crédits`,
    withdrawn: "forfait",
    withdrawnNotice: (name: string) => `${name} est forfait.`,
    withdrawnHint: (event: string) =>
      `Choisis quelqu'un d'autre sur le ${event} avant le verrou : après, un forfait rapporte 0.`,
    left: (n: number) => `Il te reste ${n} ${n <= 1 ? "crédit" : "crédits"}`,
    over: (n: number) => `${n} ${n <= 1 ? "crédit" : "crédits"} de trop`,
    of: (budget: number) => `sur ${budget} crédits`,
    more: (n: number) => `Encore ${athletesCount(n)}`,
    tooExpensive: "Équipe trop chère",
    validate: "Valider mon équipe",
    validating: "Validation en cours…",
    signIn: "Me connecter pour valider",
    ready: "Ton équipe est prête",
    readyHint: "Tu peux la changer jusqu'au verrou.",
    spent: (n: number) => `${n} ${n <= 1 ? "crédit dépensé" : "crédits dépensés"}.`,
    change: "Changer mon équipe",
    lockedEmpty: "La soirée est verrouillée, sans équipe à ton nom.",
    tiebreak: "À égalité de points, le moins de crédits dépensés passe devant.",
    teamLabel: "Mon équipe",
    /** The evening once locked (#2041, boards/2039 views 6 and 7). */
    points: (n: number) => points(n),
    summary: (rank: number, total: number, city: string | null, left: number) =>
      `${ordinal(rank)} sur ${total} ce soir${city ? ` à ${city}` : ""}, ${
        left === 0
          ? "plus aucune épreuve à courir"
          : left === 1
            ? "il reste une épreuve"
            : `il reste ${eventsCount(left)}`
      }.`,
    place: (rank: number) => ordinal(rank),
    gain: (n: number) => `+${n}`,
    gainLabel: (n: number) => points(n),
    outcome: { dns: "forfait", dnf: "abandon", dq: "disqualifié" },
    outOfTop: "hors des six",
    rankingTitle: "Le classement de la soirée",
    views: { all: "Tous", leagues: "Mes ligues" },
    viewsLabel: "Tous les joueurs ou ceux de mes ligues",
    me: "Toi",
    rankingPoints: (n: number) => pts(n),
    rankingCredits: (n: number) => credits(n),
    rankLabel: (rank: number) => `${ordinal(rank)} :`,
    teamOf: (pseudo: string) => `Équipe de ${pseudo}`,
    teamHidden: "Son équipe n'est pas visible.",
    seeMore: "Voir plus",
    noTeams: "Aucune équipe pour cette soirée.",
    noLeague: "Tu n'es dans aucune ligue Prono : ce filtre montre les joueurs de tes ligues.",
    toLeagues: "Voir les ligues",
    aloneInLeagues:
      "Personne de tes ligues n'a joué ce soir. Partage le lien pour la prochaine soirée.",
    share: "Partager le lien",
    shareTitle: "Manager express",
    shareText: "Compose ton équipe pour la soirée Manager express.",
    copied: "Lien copié",
    signInToSee: "Connecte-toi pour voir le classement de la soirée.",
    seeSignIn: "Me connecter",
    /** The scale of the evening, from EXPRESS_PLACE_POINTS (never written by hand). */
    scale: (...values: number[]) =>
      `Barème : ${values.slice(0, -1).join(", ")} et ${values.at(-1)} point pour les ${values.length} premiers de chaque épreuve.`,
  },
  managerRules: {
    subtitle:
      "Les règles générales de French Track Manager. Une ligue copie les règles en vigueur à sa création et les garde : un changement ne touche que les ligues créées ensuite.",
    team: "Budget et équipe",
    budget: "Budget de départ (crédits)",
    minTeamSize: "Taille minimum d'une équipe",
    quotas: "Quotas de l'équipe, par famille",
    quotaHint: "Au moins tant d'athlètes en tout, et de chaque sexe au moins et au plus tant.",
    family: "Famille",
    quotaBound: { min: "En tout, min", minPerSex: "Par sexe, min", maxPerSex: "Par sexe, max" },
    quotaLabel: (family: string, bound: string) => `${family}, ${bound}`,
    lineup: "Alignement",
    lineupFamilies: "Familles d'épreuves",
    familyChoice: { 3: "3, avec les concours réunis", 4: "4, sauts et lancers séparés" },
    lineupPerFamily: "Places par famille",
    lineupBench: "Remplaçants sur le banc",
    lineupSummary: (starters: number, bench: number) =>
      `${starters} titulaires et ${bench} remplaçants : il faut au moins ${starters + bench} athlètes par équipe.`,
    lineupHint:
      "Le stade compte autant de places pour chaque famille, sans place libre. Titulaires et remplaçants tiennent dans la taille minimum d'une équipe.",
    preview: "Ce que verront les joueurs",
    previewLabel: "Aperçu du stade",
    newLeaguesOnly:
      "Seules les nouvelles ligues prennent ces règles. Une ligue déjà créée garde les siennes jusqu'à la fin.",
    mercato: "Mercato",
    firstHours: "1er tour",
    nextHours: "Tours suivants",
    hours: (n: number) => `${n} h`,
    points: "Points",
    tablesDivisor: "Diviseur des points des tables",
    bonusBlock: "Bonus",
    bonuses: "Bonus sportifs (points)",
    bonus: {
      first: "1re place",
      second: "2e place",
      third: "3e place",
      personal_best: "Record personnel",
      season_best: "Meilleure perf de la saison",
      national_record: "Record national",
      area_record: "Record continental",
      world_record: "Record du monde",
    },
    pricing: "Prix proposé des athlètes",
    pricingHint:
      "Prix = courbe du niveau × participation, arrondi, jamais sous 1. Niveau : points World Athletics de la meilleure marque des 12 derniers mois (sinon le PB dégradé). Participation : courses ÷ compétitions classées où l'épreuve était au programme, sur les trois saisons passées (la dernière compte 3, la précédente 2, la plus ancienne 1 ; la saison en cours ne compte pas). L'admin garde le dernier mot.",
    curveA: "Courbe : prix à 1 000 points (a)",
    curveB: "Courbe : pente (b, en points)",
    curveCap: "Courbe : plafond en crédits",
    minFactor: "Participation proche de 0 % : coefficient",
    maxFactor: "Participation haute : coefficient",
    fullRate: "Participation haute dès (0,5 = 50 %)",
    unknownFactor: "Aucune course connue : coefficient",
    oldMarkPenalty: "Dégradé d'un PB de plus de 12 mois (0,05 = 5 %)",
    unfitFactor: "Coefficient blessé, incertain ou absent",
    season: "Saison",
    competitions: "Compétitions éligibles",
    noCompetition: "Aucune compétition à venir.",
    save: "Enregistrer les règles",
    saveBlock: "Enregistrer ce bloc",
    saving: "… en cours",
    /** The consistency banner (#1313). */
    consistent: (cheapest: number, budget: number) =>
      `Règles cohérentes : l'équipe valide la moins chère coûte ${cheapest} crédits pour un budget de ${budget}.`,
    /** The catalogue alert for a league of 10, without blocking the save (#1313). */
    coverage: {
      title: (league: number) =>
        `Le catalogue ne suffit pas pour une ligue de ${league} : certaines familles manquent d'athlètes avec un prix.`,
      line: (family: string, athletes: number, teams: number) =>
        `${family} : ${athletes} athlètes, de quoi remplir ${teams} équipes`,
    },
    /** The table of changes shown before saving (#1313). */
    changes: {
      title: "Ce qui change",
      before: "Avant",
      after: "Après",
      none: "Rien n'a changé.",
      empty: "vide",
      hint: "Rien n'est enregistré tant que tu n'as pas validé un bloc.",
      quota: (family: string, bound: string) => `Quota ${family}, ${bound}`,
    },
    inconsistent: {
      unplayable:
        "Règles incohérentes : les quotas, l'alignement et la taille minimum de l'équipe ne tiennent pas ensemble.",
      budget_too_low: (cheapest: number, budget: number) =>
        `Règles incohérentes : l'équipe valide la moins chère coûte ${cheapest} crédits, pour un budget de ${budget}.`,
      catalogue_too_small:
        "Règles incohérentes : le catalogue ne compte pas assez d'athlètes avec un prix pour remplir une équipe.",
    },
    blockSummary: {
      team: (budget: number, minTeam: number) => `${budget} crédits, ${minTeam} athlètes au moins`,
      lineup: (starters: number, bench: number) => `${starters} titulaires, ${bench} remplaçants`,
      mercato: (first: number, next: number) =>
        first === next ? `Tours de ${first} h` : roundDurations(first, next),
      points: (divisor: number) => `Tables divisées par ${divisor}`,
      bonus: "Podium et records",
      pricing: "Courbe et coefficients du prix proposé",
      competitions: (n: number) => (n === 1 ? "1 compétition" : `${n} compétitions`),
    },
    saved: "Règles enregistrées. Les prochaines ligues les utiliseront.",
    /** The tabs of Manager in the back-office (#1307). */
    tabs: "Sections Manager",
    rulesTab: "Règles",
    pointsTab: "Points",
    pricesTab: "Cotes",
    mercatosTab: "Mercatos",
  },
  /** Manager › Mercatos in the back-office (#1314): never an amount, never a count per player. */
  adminMercatos: {
    subtitle:
      "Les mercatos en cours et les tours qui n'ont pas été clôturés à l'heure. Les montants des enchères restent cachés à tous, admins compris.",
    stuckTitle: "Tours bloqués",
    runningTitle: "Mercatos en cours",
    seasonTitle: "Ligues en saison",
    noneRunning: "Aucun mercato en cours.",
    noneSeason: "Aucune ligue en saison.",
    stuck: "Bloqué",
    running: "En cours",
    round: (n: number, endsAt: string) => `Tour ${n}, fin du tour ${managerRunAt(endsAt)}`,
    bidders: (n: number, of: number) => `${n} sur ${of} ont enchéri`,
    members: (n: number) => (n === 1 ? "1 joueur" : `${n} joueurs`),
    seeMore: (n: number) => `Voir plus (${n})`,
    rerun: "Relancer la clôture du tour",
    rerunning: "Clôture en cours…",
    rerunLabel: (league: string) => `Relancer la clôture du tour de ${league}`,
    rerunDone: (n: number) =>
      n === 0
        ? "Rien à clôturer : le tour est déjà à jour."
        : n === 1
          ? "1 tour clôturé."
          : `${n} tours clôturés.`,
    codeToPassOn: (code: string) => `Code : ${code}`,
  },
  /** Manager › Cotes in the back-office (#1265): the current and suggested price of every athlete. */
  adminManagerPrices: {
    subtitle: "Admins de l'app seulement",
    curve: "Courbe de prix",
    editRules: "Modifier dans les règles",
    curveA: "Base a",
    curveB: "Pente b",
    curveCap: "Plafond",
    credits: (n: number) => `${n} cr.`,
    seasons:
      "Participation : les trois saisons passées, la dernière compte 3, la précédente 2, la plus ancienne 1. La saison en cours ne compte pas.",
    views: "Athlètes affichés",
    /** The button of the lists, with the one shown. */
    filters: (list: string, n: number) => `Filtres : ${list} (${n})`,
    /** One list in the sheet, with how many athletes it holds. */
    filterChoice: (list: string, n: number) => `${list} (${n})`,
    all: "Toutes",
    changing: "Qui changent",
    frozen: "Achetées, figées",
    missing: "Sans marque",
    ineligible: "Sans grande course",
    ineligibleHint:
      "Ces athlètes n'ont couru ni Ligue de diamant, ni grand championnat, ni Tour Gold : aucun prix ne leur est suggéré. Ils entrent dans la liste dès leur première course de ce niveau. Tu peux leur donner un prix à la main sur leur fiche.",
    current: "actuelle",
    suggested: "suggérée",
    none: "aucune",
    gap: (n: number) => (n > 0 ? `+${n}` : `−${-n}`),
    keptNote: "dans une ligue en cours, cote gardée",
    missingNote: "aucune marque : fiche à compléter",
    ineligibleNote: "ni Ligue de diamant, ni championnat, ni Tour Gold",
    level: "Niveau",
    levelValue: (points: number) => `${points.toLocaleString("fr-FR")} pts`,
    participation: "Participation",
    participationValue: (percent: number | null, factor: number) =>
      percent === null
        ? `aucune course, × ${decimal(factor)}`
        : `${percent} %, × ${decimal(factor)}`,
    openFile: "Ouvrir la fiche",
    empty: "Aucun athlète dans cette liste.",
    more: (n: number) => `Voir ${athletesCount(n)} de plus`,
    apply: (n: number) => `Appliquer les ${n} prix suggérés`,
    applyOne: "Appliquer le prix suggéré",
    upToDate: "Toutes les cotes suivent déjà la courbe.",
    keptHint: (n: number) =>
      n === 1
        ? "L'athlète acheté dans une ligue en cours garde sa cote."
        : `Les ${n} athlètes achetés dans une ligue en cours gardent leur cote.`,
    confirmTitle: (n: number) => `Appliquer ${n} ${n > 1 ? "cotes" : "cote"} ?`,
    confirmBody:
      "Le catalogue de toutes les ligues qui n'ont pas commencé leur mercato prendra ces cotes. Les athlètes déjà achetés ne bougent pas. L'action est notée dans l'Historique.",
    confirm: "Appliquer",
    applying: "Application en cours…",
    applied: (n: number, at: string) =>
      `${n} ${n > 1 ? "cotes mises" : "cote mise"} à jour à ${new Date(at).toLocaleTimeString(
        "fr-FR",
        { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" },
      )}.`,
  },
  /** Manager › Points in the back-office (#1307): the last computation of each competition. */
  adminManagerPoints: {
    title: "Points Manager",
    subtitle:
      "Calculés tout seuls après chaque résultat envoyé. Une compétition dont un résultat est arrivé après le dernier calcul se recalcule ici.",
    empty:
      "Aucun calcul pour l'instant : il se fera au premier résultat envoyé d'une compétition jouée en Manager.",
    lastRun: (at: string, teams: number) =>
      `Calcul auto · ${managerRunAt(at)} · ${teamsCount(teams)}`,
    upToDate: "À jour",
    resultsAfter: (n: number) =>
      `${n} ${n <= 1 ? "résultat envoyé" : "résultats envoyés"} après le dernier calcul`,
    recompute: "Recalculer",
    recomputeLabel: (name: string) => `Recalculer les points Manager de ${name}`,
    recomputing: "Calcul en cours…",
    computed: (n: number) => `✓ Points Manager recalculés : ${teamsCount(n)}.`,
  },
  disciplines: {
    title: "Disciplines",
    subtitle: "Tolérance du prono, marge du joker Chrono et marques plausibles, par discipline.",
    family: {
      sprint: "Sprint",
      hurdles: "Haies",
      middle: "Demi-fond",
      long: "Fond",
      relay: "Relais",
      horizontal_jumps: "Sauts horizontaux",
      vertical_jumps: "Sauts verticaux",
      throws: "Lancers",
      combined: "Épreuves combinées",
    },
    unit: { time: "s", distance: "m", points: "pts" },
    direction: { lower: "temps le plus bas", higher: "valeur la plus haute" },
    newDiscipline: "+ Nouvelle discipline",
    nameLabel: "Nom",
    familyLabel: "Famille",
    unitLabel: "Unité",
    unitName: { time: "Temps (s)", distance: "Distance (m)", points: "Points" },
    directionLabel: "Le meilleur",
    toleranceLabel: "Tolérance du prono de performance",
    create: "Créer la discipline",
    creating: "Création…",
    created: (name: string) => `✓ ${name} est créée : elle est proposée pour les épreuves.`,
    save: "Enregistrer",
    saving: "…",
    saved: "✓ Enregistré",
    /** The tolerance and the « Chrono » margin of a discipline (#1320). */
    rules: {
      line: (tolerance: string, margin: string, min: string, max: string) =>
        `Tolérance ${tolerance}, Chrono ${margin}, ${min} à ${max}`,
      tolerance: "Tolérance du prono",
      toleranceHint:
        "Écart maximal pour qu'une perf pronostiquée soit juste. Elle ne compte que si l'athlète finit sur le podium.",
      margin: "Marge du joker Chrono",
      marginHint: "Écart maximal avec la marque du vainqueur pour gagner les points du joker.",
      wholeFamily: (family: string, n: number) =>
        `Même tolérance et même marge pour toute la famille ${family} (${n} disciplines)`,
      from: (next: string | null) =>
        next
          ? `Tolérance et marge comptent à partir de ${next}. Les compétitions déjà commencées gardent leurs valeurs.`
          : "Tolérance et marge comptent à partir de la prochaine compétition. Celles déjà commencées gardent leurs valeurs.",
      saving: "Enregistrement en cours…",
      saved: (what: string, next: string | null) =>
        `Enregistré pour ${what}. Compte à partir de ${next ?? "la prochaine compétition"}.`,
      /** The bounds alone, or with the tolerance and the margin (#2379). */
      savedBounds: (what: string) => `Enregistré pour ${what}. Les bornes comptent tout de suite.`,
      savedBoth: (what: string, next: string | null) =>
        `Enregistré pour ${what}. Les bornes comptent tout de suite, la tolérance et la marge à partir de ${next ?? "la prochaine compétition"}.`,
      family: (family: string) => `toute la famille ${family}`,
      undo: "Annuler",
      undoing: "Annulation en cours…",
      undone: "Annulé : les valeurs d'avant sont revenues.",
    },
    /** The plausible marks of a discipline (#2379). */
    bounds: {
      title: "Marques plausibles",
      hint: "Une marque hors des bornes est refusée dans un prono et signalée dans un résultat. Compte tout de suite, sans toucher aux marques déjà enregistrées.",
      min: "Borne basse",
      max: "Borne haute",
      to: "à",
      suggested: (count: number, min: string, max: string) =>
        `Proposé d'après les ${count.toLocaleString("fr-FR")} marques en base : ${min} à ${max}.`,
      take: "Prendre",
    },
    /** The results of the month out of the bounds. */
    watch: {
      title: "À regarder",
      line: (name: string, n: number) =>
        `${name} : ${n} ${n <= 1 ? "marque" : "marques"} hors des bornes ce mois-ci`,
      advice: { below: "la borne basse est trop haute", above: "la borne haute est trop basse" },
      ifTrue: (n: number, advice: string[]) =>
        `${n <= 1 ? "Si elle est vraie" : "Si elles sont vraies"}, ${advice.join(" et ")}.`,
      others: (n: number) =>
        n === 1
          ? "Une autre discipline est à regarder, signalée dans la liste."
          : `${n} autres disciplines sont à regarder, signalées dans la liste.`,
    },
    /** Whether a discipline can go (#2379). */
    use: {
      events: (family: string, n: number) =>
        `${family}, utilisée par ${n} ${n <= 1 ? "épreuve" : "épreuves"} : pas de suppression.`,
      elsewhere: (family: string) =>
        `${family}, sans épreuve mais utilisée ailleurs (athlètes, joueurs ou anecdotes) : pas de suppression.`,
      never: (family: string) => `${family}, jamais utilisée.`,
      remove: "Supprimer la discipline",
      ask: (name: string) => `Supprimer ${name} ? C'est définitif.`,
      confirm: "Oui, supprimer",
      removing: "Suppression en cours…",
      keep: "Garder",
      removed: (name: string) => `${name} est supprimée.`,
    },
    /** The sheet of a discipline for a beginner (#1352). */
    sheet: {
      summary: "Fiche « C'est quoi ? » et records",
      description: (name: string) => `C'est quoi ? (${name}, 400 caractères au plus)`,
      tip: (name: string) => `Conseil de prono (${name}, 300 caractères au plus)`,
      textsHint: "Texte brut, sans retour à la ligne. Un champ vide n'est pas affiché.",
      saveTexts: "Enregistrer les textes",
      recordsTitle: "Records",
      recordsHint:
        "La date de mise à jour est celle de l'enregistrement. Une marque vide retire le record.",
      record: (scope: "world" | "france", gender: "F" | "M" | "X") =>
        `${scope === "world" ? "Record du monde" : "Record de France"} ${
          gender === "F" ? "femmes" : gender === "M" ? "hommes" : "mixte"
        }`,
      mark: "Marque",
      holder: "Détenteur",
      holderPlaceholder: "Nom (pays)",
      year: "Année",
      saveRecord: "Enregistrer le record",
      updatedOn: (day: string) =>
        `Mis à jour le ${new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })}`,
    },
  },
  /** Races of the athletes (#1264): meetings of the past, counts and corrections. */
  eveningResults: {
    title: "Toute la soirée",
    back: "Soirées",
    enter: "Saisir toute la soirée",
    intro:
      "Dépose le PDF du chronométreur (5 Mo au plus) ou colle les résultats : seules les finales sont lues. Rien n'est gardé ni envoyé avant ton accord.",
    pdf: "PDF du chronométreur",
    paste: "Ou colle les résultats",
    read: "Lire la soirée",
    reading: "Lecture en cours…",
    skipped: (n: number) =>
      `${n} ${n <= 1 ? "bloc laissé de côté" : "blocs laissés de côté"} : séries, demies ou qualifications. Ouvre ces épreuves une à une.`,
    ready: "Prêt",
    toFix: "À régler",
    same: "Identique : ignoré",
    different: "Podium modifié",
    open: "Pronos encore ouverts : vérifie l'heure",
    sent: "Envoyé",
    unmatched: (n: number) => `${n} ${n <= 1 ? "nom non reconnu" : "noms non reconnus"}`,
    problem: {
      EVENT_UNKNOWN: "Épreuve non reconnue dans cette compétition",
      EVENT_AMBIGUOUS: "Plusieurs épreuves possibles : choisis la bonne dans la liste",
      ATHLETE_UNKNOWN: "Un athlète du podium n'est pas reconnu",
      MARK_OUT_OF_RANGE: "Une marque est hors bornes",
      RESULT_INVALID: "Podium impossible : vérifie les places et les marques",
      NOBODY_RANKED: NOBODY_RANKED_HINT,
      NO_RESULT: "Aucun résultat lu",
    },
    confirmMark: "Je confirme les marques hors bornes",
    correct: "Corriger le résultat déjà envoyé",
    sendOne: "Envoyer",
    sending: "Envoi en cours…",
    retry: "Renvoyer",
    sendAll: (n: number) => `Envoyer ${n === 1 ? "le podium" : `les ${n} podiums`}`,
    nothingToSend: "Rien à envoyer pour l'instant",
    fileHint: "Le fichier est lu puis oublié.",
    before: "Déjà envoyé",
    after: "Dans ce document",
    chooseEvent: "Quelle épreuve ?",
    chooseEventPlaceholder: "Choisis l'épreuve",
    change: "Changer",
    nameAlmost: (name: string) => `« ${name} » n'est pas reconnu. Qui est-ce ?`,
    nameNone: "Aucun nom proche dans la liste de départ.",
    nameChoose: "Choisis un athlète",
    markCard: "Une marque est hors bornes. Vérifie-la dans le document, puis confirme.",
    markConfirmed: "Marque confirmée",
    details: "Voir la feuille",
    sheetTitle: (title: string) => `Feuille : ${title}`,
    close: "Fermer",
    previous: "Précédente",
    next: "Suivante",
    effect:
      "À l'envoi, l'épreuve est terminée : les pronos sont comptés et les points des joueurs calculés.",
    place: (n: number | null) => (n === null ? "—" : `${n}.`),
    status: {
      ok: "Classé",
      dns: "DNS (non partant)",
      dnf: "DNF (abandon)",
      dq: "DQ (disqualifié)",
    },
    noMark: "sans marque",
  },
  adminRaces: {
    title: "Meetings passés",
    intro:
      "Un dépôt par meeting : chaque athlète relié compte une course au niveau du meeting. Le fichier est lu puis oublié : seuls les athlètes et leurs épreuves sont gardés.",
    levels: {
      diamond_league: "Ligue de diamant",
      championship: "Grand championnat",
      france_elite: "France Élite",
      tour_gold: "Tour Gold",
      other: "Autre (ne compte pas)",
    },
    levelLabel: "Niveau",
    day: (day: string) =>
      new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    kinds: { results: "Résultats", start_list: "Liste de départ" },
    kindLabel: "Contenu",
    name: "Nom du meeting",
    date: "Date",
    sources: {
      pdf: "PDF du chronométreur",
      html: "Page de résultats enregistrée (.html)",
      text: "Texte collé",
    },
    sourceLabel: "Format",
    file: "Fichier",
    fileHint: "5 Mo et 50 pages au plus.",
    paste: "Une ligne par athlète : nom ; épreuve",
    pastePlaceholder: "Prénom NOM;100 m",
    preview: "Voir l'aperçu",
    previewing: "Lecture en cours…",
    summaryTitle: "Résumé de la lecture",
    tileKnown: (n: number) => `reconnu${n > 1 ? "s" : ""}, relié${n > 1 ? "s" : ""}`,
    tileUnknown: (n: number) => `inconnu${n > 1 ? "s" : ""}`,
    tileCheck: "à vérifier",
    duplicates: (n: number) => `${n} doublon${n > 1 ? "s" : ""} : une seule course chacun.`,
    takeRecords: "Reprendre PB et SB lus dans la liste",
    takeRecordsHint: (n: number) =>
      `${n} athlète${n > 1 ? "s" : ""} ${n > 1 ? "ont" : "a"} un PB ou un SB. Ils sont proposés sur la fiche de l'athlète, rien n'est écrit sans ton accord.`,
    importUndo: (n: number) => `Annuler la création de ${n} athlète${n > 1 ? "s" : ""}`,
    importUndoHint:
      "Retire seulement les athlètes créés par cet enregistrement ; le meeting reste. La trace est dans l'Historique.",
    importUndoing: "Annulation en cours…",
    importUndone: "Création annulée.",
    report: "Athlètes lus",
    linkedTo: (name: string) => `Relié à ${name}`,
    unknown: "Inconnu du catalogue",
    linkTo: (name: string) => `Relier ${name} à`,
    ignore: "Ignorer",
    createAll: (n: number) => `Créer les ${n}`,
    createAllTitle: (n: number) => `Créer ${n} athlète${n > 1 ? "s" : ""} ?`,
    createAllHint:
      "Ils seront créés quand tu enregistreras le meeting, sans prix : la file « À traiter » les propose ensuite.",
    createAllConfirm: "Oui, les créer",
    createAllCancel: "Pas maintenant",
    create: "Créer",
    createLine: (name: string) => `Créer ${name}`,
    created: "Créé, compté dans la course",
    createdCount: (n: number) => `${n} athlète${n > 1 ? "s" : ""} à créer`,
    undoCreate: "Annuler",
    undoCreateLine: (name: string) => `Annuler la création de ${name}`,
    cannotCreate: {
      duplicate: "Un athlète de ce nom existe déjà : relie-le ci-dessous.",
      incomplete: "Pays ou sexe absent de la liste : ajoute-le à la main.",
    },
    nearTitle: (name: string, match: string) => `${name} ressemble à ${match}`,
    nearWhy: "Même pays, nom proche ou même nom de famille.",
    nearYes: "Oui, la relier",
    nearYesLine: (name: string) => `Oui, relier ${name}`,
    nearNo: "Non, un autre",
    nearNoLine: (name: string) => `Non, ${name} est un autre athlète`,
    nearKept: "Reliée : le nom lu est gardé comme variante.",
    noEvent: "Épreuve non précisée",
    duplicate: (lines: number) => `${lines} lignes, une seule course`,
    save: "Enregistrer le meeting",
    saving: "Enregistrement en cours…",
    saved: "Meeting enregistré.",
    list: "Meetings enregistrés",
    empty: "Aucun meeting passé : dépose le premier ci-dessus.",
    newMeeting: "Déposer un meeting",
    athletes: (n: number) => `${n} athlète${n > 1 ? "s" : ""}`,
    entries: "Athlètes du meeting",
    reimport: "Recoller ou corriger",
    reimportHint: "Nom, date, niveau et liste : la nouvelle liste remplace l'ancienne.",
    deleteTitle: "Supprimer ce meeting",
    deleteHint: "Ses courses ne comptent plus. Rien d'autre n'est touché.",
    deleteSubmit: (name: string) => `Supprimer ${name}`,
    deleting: "Suppression en cours…",
    deleted: "Meeting supprimé.",
    races: "Courses par saison",
    racesHint:
      "Meetings passés, puis compétitions du jeu de la saison en cours. Une correction se garde à part.",
    noRaces: "Aucune course comptée pour l'instant.",
    season: (name: string) => `Saison ${name}`,
    raceCount: (n: number) => `${n} course${n > 1 ? "s" : ""}`,
    adjusted: (delta: number) => `dont correction ${delta > 0 ? "+" : "−"}${Math.abs(delta)}`,
    correctTitle: "Corriger un compte",
    correctSeason: "Saison",
    correctCount: "Courses (0 à 30)",
    correct: "Corriger le compte",
    correcting: "Correction en cours…",
    proposals: "PB et SB lus dans un PDF",
    proposalsHint: "Rien n'est écrit sans toi : reprends ou ignore chaque valeur.",
    proposal: (kind: string, discipline: string, mark: string) => `${kind} ${discipline} : ${mark}`,
    proposalFrom: (meeting: string, current: string | null) =>
      current ? `Lu à ${meeting}, actuel : ${current}` : `Lu à ${meeting}, aucun actuellement`,
    take: "Reprendre",
    refuse: "Ignorer",
    competitionLevel: "Niveau pour le Manager",
    competitionLevelHint:
      "Les engagés de la compétition comptent une course à ce niveau, dans la saison en cours.",
    saveLevel: "Enregistrer le niveau",
  },
  adminAthletes: {
    queue: {
      title: "À traiter",
      entry: (n: number) => `Traiter les ${n} à la suite`,
      entryHint: "Une carte à la fois, avec la correction déjà proposée.",
      back: "Athlètes",
      progress: (done: number, total: number) => `${done} sur ${total}`,
      kind: {
        to_link: "à relier",
        no_discipline: "sans discipline",
        duplicate: "doublon possible",
        no_price: "sans prix",
        record_gap: "écart de record",
        no_record: "sans record",
      },
      ctx: {
        to_link: (n: number) =>
          n === 0
            ? "Aucun élément Wikidata ne ressemble à ce nom."
            : `${n} élément${n > 1 ? "s" : ""} Wikidata possible${n > 1 ? "s" : ""}, du plus probable au moins probable.`,
        no_discipline: "Sans discipline principale : il ne peut pas entrer au catalogue.",
        no_price: "Sans prix : il n'est pas au catalogue du Manager.",
        no_record: "Aucun record personnel connu.",
        record_gap: (discipline: string) =>
          `${discipline}. Record corrigé à la main ; une source lit une autre valeur.`,
        duplicate: "Deux fiches au même nom.",
      },
      proposal: {
        link: "Candidats Wikidata",
        deduced: "Déduit de ses courses en base",
        duplicate: "Proposition",
        price: "Proposition",
        gap: "Les deux valeurs",
      },
      link: (rank: number) => (rank === 1 ? "Relier au 1er" : `Relier au ${rank}e`),
      noneMatches: "Aucun ne correspond",
      take: (discipline: string) => `Prendre ${discipline}`,
      otherDiscipline: "Choisir une autre discipline",
      chooseDiscipline: "Choisir une discipline",
      mergeKeeps: (keep: string, entries: number) => `Garder la fiche ${keep} (${entries} départs)`,
      mergeInto: (drop: string, entries: number) =>
        `Y reporter la fiche ${drop} (${entries} départs)`,
      mergeFinal: "La fusion ne s'annule pas.",
      notDuplicate: "Pas un doublon",
      priceSuggested: (price: number) => `Mettre ${price} cr.`,
      priceFloor: (price: number) => `Mettre ${price} cr. (prix plancher, faute de marque)`,
      priceLine: (price: number) => `${price} cr.`,
      priceBasisFloor: "Prix plancher, faute de marque.",
      priceBasis: (mark: string, points: number) => `Pour ${mark}, ${points} points.`,
      keep: "Garder ta correction",
      takeValue: (mark: string) => `Prendre ${mark}`,
      noRecordHint: "Rien à valider ici : ouvre la fiche pour saisir un record.",
      sourceReads: (source: string, mark: string) => `${source} lit ${mark}`,
      skip: "Passer, plus tard",
      openFile: "Ouvrir la fiche",
      doing: "… en cours",
      undo: "Annuler",
      onlyPassed:
        "Il ne reste que des cartes passées : elles reviennent dans l'ordre où tu les as passées.",
      done: {
        link: "Athlète relié à Wikidata.",
        absent: "Noté : pas d'élément Wikidata.",
        discipline: "Discipline ajoutée.",
        merge: "Fiches fusionnées.",
        notDuplicate: "Noté : ces deux fiches ne seront plus proposées.",
        price: "Prix enregistré.",
        keep: "Gardé. Plus d'alerte tant que la source ne change pas.",
        take: "Record pris de la source.",
        undone: "Annulé.",
      },
      finished: "Tout est traité",
      finishedHint: "Il ne reste aucune carte à traiter.",
      backToList: "Retour aux athlètes",
      footer:
        "Ordre de la file : ce qui bloque le jeu d'abord (à relier, sans discipline, doublons), puis les prix, puis les records. Chaque action est notée dans l'Historique.",
    },
    quality: {
      title: "Qualité des données",
      to_link: "À relier",
      duplicates: "Doublons possibles",
      no_discipline: "Sans discipline",
      no_price: "Sans prix",
      no_record: "Sans record",
      all: "Tous",
      filtered: (label: string) => `Filtre : ${label}`,
    },
    deduced: {
      take: (n: number) =>
        n === 1 ? "Prendre la discipline déduite" : `Prendre les ${n} disciplines déduites`,
      hint: "Déduites de leurs courses en base : l'épreuve doit porter exactement le nom de la discipline.",
      pending: "Ajout en cours…",
      done: (n: number) =>
        n === 1
          ? "C'est fait : 1 athlète a sa discipline."
          : `C'est fait : ${n} athlètes ont leur discipline.`,
      nothing: "Rien à ajouter : ces athlètes ont déjà une discipline.",
      undo: "Annuler",
      undone: "C'est annulé.",
    },
    proposedPrices: {
      apply: (n: number) =>
        n === 1 ? "Appliquer le prix proposé" : `Appliquer les ${n} prix proposés`,
      pending: "Application en cours…",
      hint: "Calculés sur leurs records. Un athlète sans marque reste à fixer à la main, comme celui qui n'a couru ni Ligue de diamant, ni grand championnat, ni Tour Gold.",
      withoutMark: (n: number) =>
        n === 1
          ? "1 athlète sans marque reste à fixer."
          : `${n} athlètes sans marque restent à fixer.`,
      done: (n: number) =>
        n === 1
          ? "C'est fait : 1 athlète a son prix."
          : `C'est fait : ${n} athlètes ont leur prix.`,
      nothing: "Rien à appliquer : ces athlètes ont déjà un prix.",
      undo: "Annuler",
      undone: "C'est annulé.",
    },
    safeLinks: {
      take: (n: number) => (n === 1 ? "Relier le lien sûr" : `Relier les ${n} liens sûrs`),
      hint: "Un lien est sûr quand le nom, le pays et la discipline concordent : un seul candidat sur Wikidata. Les autres se choisissent un par un dans la file.",
      pending: "Liaison en cours…",
      done: (n: number) =>
        n === 1
          ? "C'est fait : 1 athlète est relié à Wikidata."
          : `C'est fait : ${n} athlètes sont reliés à Wikidata.`,
      nothing: "Rien à relier : ces liens ne sont plus sûrs ou sont déjà posés.",
      undo: "Annuler",
      undone: "C'est annulé : ces athlètes seront cherchés de nouveau.",
    },
    duplicate: {
      title: (remaining: number) => `Doublon possible, 1 sur ${remaining}`,
      reasonSpelling: "Même nom, même catégorie : deux fiches pour la même personne ?",
      reasonAccent: "Même nom à un accent près (ou une majuscule, un tiret) et même catégorie.",
      keepsMostUsed: "Fusionner garde la fiche la plus utilisée.",
      notDuplicate: "Pas un doublon",
      merge: "Fusionner",
      /** The sheet that asks before a merge from a card (#3032). */
      confirm: {
        title: "Fusionner ces deux fiches ?",
        keep: "Fiche gardée",
        drop: "Fiche supprimée",
        country: (keep: string, drop: string) => `Pays différents : ${keep} et ${drop}.`,
        discipline: (keep: string, drop: string) => `Disciplines différentes : ${keep} et ${drop}.`,
        check: "Vérifie que c'est bien la même personne.",
      },
      wikidata: "Relié à Wikidata",
      byHand: "Créé à la main",
      entries: (n: number) => (n === 1 ? "1 liste de départ" : `${n} listes de départ`),
      predictions: (n: number) => (n === 1 ? "1 prono" : `${n} pronos`),
      noDiscipline: "Sans discipline",
      marked: "C'est noté : ces deux fiches ne seront plus proposées.",
      undo: "Annuler",
    },
    filterDiscipline: "Par discipline",
    filterGender: "Par sexe",
    filterCountry: "Par pays",
    all: "Tous",
    found: athletesCount,
    title: "Athlètes",
    saved: "Enregistré.",
    identity: "Identité",
    managerPrice: "Prix French Track Manager",
    managerPriceHint:
      "L'enchère minimale au mercato, en crédits. Vide : l'athlète n'est pas dans le catalogue.",
    managerPriceLabel: "Prix (crédits)",
    suggestedPrice: (price: number) => `Prix proposé : ${price}`,
    suggestedBasis: {
      recent: (mark: string, total: number) =>
        `Meilleure marque des 12 derniers mois : ${mark}, ${points(total)} World Athletics.`,
      old_pb: (mark: string, total: number, percent: number) =>
        `PB de plus de 12 mois (${mark}) dégradé de ${percent} % : ${points(total)} World Athletics.`,
    },
    suggestedFactors: "État compris.",
    suggestedLevel: (price: number) => `Niveau : ${decimal(price)} cr. sur la courbe.`,
    suggestedParticipation: (percent: number | null, seasons: string[], factor: number) =>
      percent === null
        ? `Aucune course connue : × ${decimal(factor)}.`
        : `Participation ${percent} % (${seasons.join(", ")}) : × ${decimal(factor)}.`,
    takeSuggestedPrice: "Reprendre ce prix",
    takingSuggestedPrice: "Reprise…",
    noSuggestedPrice:
      "Pas de prix proposé : il faut une marque dans la discipline principale, couverte par les tables World Athletics.",
    condition: "État",
    conditions: {
      fit: "En forme",
      doubtful: "Blessé ou incertain",
      out: "Saison blanche ou retraite",
    },
    saveProfile: "Enregistrer l'état",
    savingProfile: "Enregistrement…",
    name: "Nom",
    gender: "Catégorie",
    disciplines: "Disciplines, PB et SB",
    noDiscipline: "Aucune discipline : ajoute-en une ci-dessous.",
    main: "Principale",
    makeMain: "Principale",
    remove: (discipline: string) => `Retirer ${discipline}`,
    mark: (kind: string, discipline: string) => `${kind} au ${discipline}`,
    date: "Date",
    saveRecords: (discipline: string) => `Enregistrer PB et SB du ${discipline}`,
    /** Where a record comes from (#1319); the manual one is protected from the sources. */
    recordSource: {
      admin: "Corrigé à la main, protégé",
      results: "D'après nos résultats",
      wikidata: "Wikidata",
      world_athletics: "World Athletics",
      start_list: "PDF des listes de départ",
    },
    recordsLegend: "PB : record perso. SB : meilleure marque de la saison.",
    /** A value read by a source, different from a manual record (#1319). */
    recordGap: {
      count: (n: number) => `${n} ${n === 1 ? "écart" : "écarts"} à trancher sur cette fiche`,
      source: { wikidata: "Wikidata", world_athletics: "World Athletics" },
      says: (source: string, mark: string, day: string) => `${source} dit ${mark} (lu le ${day}).`,
      keep: (mark: string) => `Garder ${mark}`,
      take: (mark: string) => `Prendre ${mark}`,
      keeping: "Enregistrement en cours…",
      taking: "Remplacement en cours…",
      kept: "Gardé. Plus d'alerte tant que la valeur lue ne change pas.",
      taken: (source: string) => `Valeur prise de ${source}. « Annuler » remet ta correction.`,
      reopened: "Choix annulé : l'écart est de nouveau à trancher.",
      undo: "Annuler",
      undoing: "Annulation en cours…",
      order:
        "Ordre des sources : ta correction à la main, puis World Athletics, puis Wikidata. Une correction n'est jamais écrasée ; un écart revient seulement si la valeur lue change encore.",
    },
    addDiscipline: "Ajouter une discipline",
    choose: "Choisir…",
    create: "Nouvel athlète",
    /** The red "+" of the list (#2012). */
    addMenu: {
      label: "Ajouter des athlètes",
      create: "Créer un athlète",
      paste: "Coller des athlètes",
      importMeeting: "Importer un meeting",
    },
    createSubmit: "Créer l'athlète",
    mainDiscipline: "Discipline principale",
    offCatalogueNoMainDiscipline: "Absent du catalogue : discipline principale manquante",
    toLink: "À relier",
    toLinkCount: (count: number) => `${count} athlète${count > 1 ? "s" : ""} à relier`,
    toLinkHint:
      "Le script n'a pas pu relier ces athlètes tout seul. Choisis le bon élément Wikidata, ou dis qu'il n'y en a pas.",
    toLinkMore: (shown: number, total: number) => `${shown} affichés sur ${total}.`,
    noCandidate: "Aucun candidat trouvé.",
    candidateBorn: (date: string) => `Né(e) le ${date}`,
    openWikidata: (label: string) => `Voir ${label} sur Wikidata (nouvel onglet)`,
    itsHim: "C'est lui",
    linking: "Enregistrement…",
    notInWikidata: "Pas dans Wikidata",
    marking: "Enregistrement…",
    wikidata: "Wikidata",
    wikidataStatus: {
      linked: "Relié",
      to_review: "À relier",
      absent: "Pas dans Wikidata",
      unknown: "Pas encore cherché",
    },
    wikidataToReviewHint: "Choisis l'élément dans la liste « À relier » des athlètes.",
    unlink: "Défaire le lien",
    unlinking: "Suppression du lien…",
    /** The spellings the imports link to the athlete without a question (#3344). */
    variants: {
      title: "Autres écritures du nom",
      hint: "Les imports les reconnaissent sans question. Une écriture est à quelqu'un d'autre ? Retire-la : le prochain import reposera la question.",
      remove: "Retirer",
      removeLabel: (name: string) => `Retirer l'écriture ${name}`,
      removing: "Retrait en cours…",
    },
    worldAthletics: {
      title: "World Athletics",
      toLink: "À relier à World Athletics",
      toLinkHint:
        "Le script a trouvé une fiche World Athletics, mais le nom, le pays ou la discipline ne concordent pas. Ouvre-la, puis relie la bonne, ou dis qu'aucune ne correspond.",
      open: "Voir la fiche",
      openLabel: (name: string) => `Voir la fiche World Athletics de ${name} (nouvel onglet)`,
      link: "Relier",
      linkLabel: (page: string, athlete: string) => `Relier ${athlete} à la fiche ${page}`,
      none: "Aucune ne correspond",
      noneLabel: (athlete: string) => `Aucune fiche World Athletics ne correspond à ${athlete}`,
      status: {
        linked: "Fiche reliée",
        to_review: "Fiche à choisir",
        absent: "Pas de fiche World Athletics",
        unknown: "Pas encore lue",
      },
      toReviewHint: "Choisis la fiche dans la liste « À relier à World Athletics » des athlètes.",
      idLabel: "Adresse de la fiche ou numéro",
      idHint:
        "Colle l'adresse de sa fiche sur worldathletics.org. Ses PB et SB arrivent au prochain passage du script.",
      save: "Relier",
      absent: "Pas de fiche World Athletics",
    },
    suggestedDisciplines: "Disciplines vues sur Wikidata",
    suggestedDisciplinesHint: "L'athlète n'a aucune discipline : tu peux reprendre celles-ci.",
    takeDiscipline: (discipline: string) => `Ajouter ${discipline}`,
    paste: {
      title: "Coller des athlètes",
      label: "Colle la liste des athlètes",
      placeholder:
        "Nom;Pays;Sexe;Discipline;Autres disciplines;PB;SB\nZoé Exemple;FRA;F;100 m;200 m;11.20;11.35",
      hint: "Une ligne par athlète, 500 au plus. Virgules, points-virgules ou tabulations. Sans en-tête, les colonnes suivent cet ordre : nom, pays, sexe (F ou M), discipline principale, autres disciplines (séparées par « | »), PB, SB. Les marques vont dans la discipline principale. Une liste de départ ou de résultats collée telle quelle est aussi lue : épreuve, sexe, pays, record et saison sont repris de la liste, et les titres, séries et en-têtes sont sautés.",
      analyse: "Analyser",
      analysing: "Analyse en cours…",
      report: "Aperçu de l'import",
      summary: (create: number, known: number, confirm: number, invalid: number) =>
        `${create} à créer, ${known} déjà ${known > 1 ? "connus" : "connu"}, ${confirm} à confirmer, ${invalid} ${invalid > 1 ? "lignes invalides" : "ligne invalide"}`,
      status: {
        new: "À créer",
        known: "Déjà connu",
        to_confirm: "À confirmer",
        invalid: "Ligne invalide",
      },
      knownAs: (name: string, country: string) => `Déjà là : ${name}, ${country}`,
      closeTo: (name: string, country: string, sex: "F" | "M" | null) =>
        `Proche de ${name}, ${withSex(country, sex)}`,
      repeated: "Proche d'une ligne plus haut dans le collage.",
      create: "Créer cet athlète",
      problems: {
        NAME_MISSING: "Il manque le nom.",
        NAME_TOO_LONG: "Nom trop long (80 caractères au plus).",
        COUNTRY_INVALID: "Pays : un code à trois lettres (FRA, USA…).",
        GENDER_INVALID: "Sexe : F ou M.",
        DISCIPLINE_MISSING: "Il manque la discipline principale.",
        DISCIPLINE_UNKNOWN: "Discipline inconnue : choisis un nom de la liste des disciplines.",
        MARK_INVALID: "PB ou SB illisible pour la discipline principale.",
      },
      apply: (n: number) => `Créer ${n} ${n > 1 ? "athlètes" : "athlète"}`,
      applying: "Création en cours…",
      created: (n: number) => `${n} ${n > 1 ? "athlètes créés" : "athlète créé"}.`,
    },
    merge: {
      title: "Fusionner avec…",
      hint: "Cette fiche est un doublon ? Cherche l'athlète à garder : engagés, résultats, cotes, pronos, défis, Manager, records, autres écritures du nom et lien Wikidata passent sur lui, puis cette fiche disparaît.",
      search: "Nom de l'athlète à garder",
      searchSubmit: "Chercher",
      noMatch: "Aucun autre athlète ne correspond.",
      /** The sex tells the men's, women's and mixed relay teams of a country apart (#2919). */
      choose: (name: string, country: string, gender: string) =>
        `Garder ${name}, ${country}, ${gender}`,
      confirmTitle: (from: string, into: string) => `Fusionner ${from} dans ${into} ?`,
      confirmBody: "Tout passe sur l'athlète gardé, puis le doublon est supprimé. C'est définitif.",
      confirm: "Fusionner",
      merging: "Fusion en cours…",
      cancel: "Annuler",
      conflicts: "Fusion impossible : les deux athlètes se retrouvent ici.",
      conflictEvent: (competition: string, discipline: string, gender: string) =>
        `${competition}, ${discipline} ${gender}`,
      conflictManager: (league: string) => `Équipes de la ligue Manager « ${league} »`,
      merged: "Athlètes fusionnés.",
    },
    deletion: {
      title: "Supprimer l'athlète",
      hint: "Il n'est utilisé nulle part : tu peux supprimer sa fiche. C'est définitif.",
      ask: "Supprimer cette fiche…",
      confirm: "Oui, supprimer la fiche",
      deleting: "Suppression en cours…",
      blocked: "Suppression impossible :",
      uses: {
        entries: "engagé dans une épreuve (ou coté)",
        performances: "a un résultat ou une performance",
        predictions: "présent dans un prono ou un défi FrenchTrack",
        manager: "dans une équipe, une enchère ou une compo Manager",
      },
      deleted: "Athlète supprimé.",
    },
  },
  // Double vérification du back-office (#1296).
  adminSecondFactor: {
    title: "Double vérification",
    enrollIntro:
      "Le back-office demande, en plus du code reçu par e-mail, un code de ton appli d'authentification (Google Authenticator, Microsoft Authenticator, 1Password…). À faire une fois ; ensuite, un code à chaque connexion.",
    start: "Afficher mon QR code",
    starting: "Préparation en cours…",
    scan: "1. Scanne ce QR code avec ton appli.",
    qrAlt: "QR code à scanner avec ton appli d'authentification",
    secretLabel: "Pas de QR code ? Ajoute le compte dans l'appli avec ce code de secours :",
    secretKeep:
      "Garde ce code de secours en lieu sûr : il remet le compte dans l'appli si tu changes de téléphone.",
    codeStep: "2. Tape le code à 6 chiffres que l'appli affiche.",
    verifyIntro:
      "Ouvre ton appli d'authentification et tape le code à 6 chiffres de French Track Prono.",
    freshIntro: "Action sensible : tape un nouveau code de ton appli pour continuer.",
    codeLabel: "Code de l'appli",
    verify: "Valider",
    verifying: "Vérification en cours…",
    done: "C'est bon : ouverture du back-office…",
    lost: "Plus accès à ton appli ? Le responsable de l'app peut retirer ta double vérification depuis Supabase.",
  },
  adminTeam: {
    title: "Équipe admin",
    subtitle: "Qui peut ouvrir le back-office. Chaque ajout ou retrait est noté dans l'Historique.",
    role: { owner: "Propriétaire", admin: "Admin" },
    lastSignIn: (date: string) => `Dernière connexion : ${date}`,
    neverSignedIn: "Jamais connecté",
    secondFactorOn: "2FA activée",
    secondFactorPending: "En attente",
    pendingHint: "N'a pas encore activé sa double vérification : pas d'accès d'ici là.",
    add: "+ Ajouter un admin",
    freshCodeFirst: "Ajouter ou retirer un admin demande d'abord un nouveau code de ton appli.",
    sheetTitle: "Ajouter un admin",
    pseudoLabel: "Pseudo du joueur",
    pseudoHint: "Le joueur doit déjà avoir un compte.",
    warning: "Ne donne ce rôle qu'à une personne de confiance.",
    confirm: "Je confirme donner l'accès au back-office",
    cancel: "Annuler",
    submit: "Ajouter",
    submitting: "Ajout en cours…",
    added: (pseudo: string) =>
      `${pseudo} est admin : le back-office lui sera ouvert dès sa double vérification activée.`,
    remove: (pseudo: string) => `Retirer ${pseudo}`,
    removeTitle: (pseudo: string) => `Retirer ${pseudo} de l'équipe ?`,
    removeBody:
      "L'accès au back-office est retiré tout de suite. Le retrait est noté dans l'Historique.",
    removeSubmit: "Retirer",
    removing: "Retrait en cours…",
    removed: (pseudo: string) => `${pseudo} n'est plus admin.`,
    rulesTitle: "Règles de sécurité",
    rules: [
      "Seul le propriétaire ajoute ou retire un admin ; il ne peut pas être retiré.",
      "Un nouvel admin n'a accès qu'après avoir activé sa double vérification (2FA).",
      "Chaque ajout ou retrait demande un code frais de l'appli et s'inscrit dans l'Historique.",
    ],
  },
  adminDashboard: {
    title: (pseudo: string) => `Salut ${pseudo}`,
    subtitle: (competition: string, day: number | null, waiting: number | null) =>
      [
        competition,
        day === null ? null : `jour ${day}`,
        waiting === null
          ? null
          : waiting === 0
            ? "rien ne t'attend"
            : `${waiting} ${waiting === 1 ? "chose t'attend" : "choses t'attendent"}`,
      ]
        .filter(Boolean)
        .join(", "),
    noDevice:
      "Aucun de tes appareils ne reçoit les notifications : les alertes (finales à préparer, résultats à saisir, signalements) ne t'arrivent pas.",
    turnOnDevice: "Activer les notifications",
    enterEvening: "Saisir la soirée",
    newCompetition: "+ Compétition",
    next48h: "Prochaines 48 h",
    noLock: "Aucun verrou dans les 48 h.",
    when: { tonight: "Ce soir", tomorrow: "Demain" },
    lockIn: (minutes: number) =>
      minutes < 60 ? `verrou dans ${minutes} min` : `verrou dans ${Math.floor(minutes / 60)} h`,
    checks: { startList: "Départ", odds: "Cotes", frenchTrack: "FrenchTrack", result: "Résultat" },
    checkState: (label: string, ok: boolean) => `${label} : ${ok ? "prêt" : "manquant"}`,
    action: {
      promote: "Qualifier le tour suivant",
      prepare: "Préparer l'épreuve",
      odds: "Poser les cotes",
      challenge: "Poser le défi",
    },
    todo: "À faire",
    todoLevel: { urgent: "Urgent", todo: "À faire", info: "À traiter" },
    todoLine: {
      results: (n: number) => `${n} ${n === 1 ? "résultat" : "résultats"} à saisir`,
      odds: (n: number) => `${n} ${n === 1 ? "finale" : "finales"} sans cotes avant le verrou`,
      nextRound: (n: number) => `${n} ${n === 1 ? "passage" : "passages"} au tour suivant à faire`,
      challenges: (n: number) =>
        `${n} ${n === 1 ? "défi" : "défis"} « Battez FrenchTrack » à poser`,
      reports: (n: number) => `${n} ${n === 1 ? "signalement" : "signalements"} à traiter`,
      athletes: (n: number) => `${n} ${n === 1 ? "athlète" : "athlètes"} à relier à Wikidata`,
      recordGaps: (n: number) =>
        `${n} ${n === 1 ? "écart" : "écarts"} entre une correction et Wikidata à trancher`,
      clubs: (n: number) => `${n} ${n === 1 ? "club" : "clubs"} à valider`,
      ideas: (n: number) => `${n} ${n === 1 ? "idée reçue" : "idées reçues"}`,
    },
    allDone: "Tout est à jour",
    partial: "Une partie de la liste n'a pas pu être lue. Recharge la page.",
    unavailable: "—",
    pulse: "Pouls du jeu",
    pulseTiles: {
      turnout: "Ont joué la dernière soirée",
      active: "Actifs sur 7 jours",
      newPlayers: "Nouveaux cette semaine",
      leagues: "Ligues créées",
      manager: "Équipes Manager",
      predictions: "Pronos la dernière soirée",
    },
    percent: (n: number) => `${n} %`,
    /** A change, its sign always written: « +3 », « −2 », « 0 ». */
    change: (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0"),
    vsPriorEvening: (change: string) => `${change} pts vs soirée d'avant`,
    vsPriorWeek: (change: string) => `${change} vs 7 jours d'avant`,
    thisWeek: "Cette semaine",
    noEvening: "Pas encore de soirée",
    firstEvening: "Première soirée",
    mercatos: (n: number) =>
      n === 0
        ? "Aucun mercato en cours"
        : n === 1
          ? "1 mercato en cours"
          : `${n} mercatos en cours`,
    eveningFinals: (n: number) => (n <= 1 ? `${n} finale` : `${n} finales`),
    next: "Prochaine compétition",
    daysLeft: (n: number) => (n <= 0 ? "En cours" : `J-${n}`),
    finals: (place: string, n: number) =>
      `${place ? `${place}, ` : ""}${n} ${n <= 1 ? "finale" : "finales"}`,
    startLists: "Listes de départ",
    odds: "Cotes saisies",
    of: (done: number, total: number) => `${done} / ${total}`,
    recent: "Dernières actions",
    noAction: "Aucune action pour l'instant.",
    allActions: "Tout l'historique ›",
    health: "Santé de l'app",
    healthState: { ok: "OK", watch: "À voir", failing: "En échec" },
    healthErrors: "Erreurs (24 h)",
    errorsCount: (n: number) =>
      n === 0 ? "Aucune erreur en prod" : `${n} ${n === 1 ? "erreur" : "erreurs"} en prod`,
    errorsInSentry: "À lire dans Sentry ›",
    jobs: {
      trophies: "Trophées",
      wikidata: "Athlètes (Wikidata)",
      clubs: "Clubs",
      "inactive-accounts": "Comptes inactifs",
      "push-notifications": "Envoi des notifications",
      "manager-rounds": "Tours du Manager",
      "manager-lineup-carry-over": "Compos Manager reconduites",
      "league-seasons": "Saisons des ligues",
      "joker-cuts": "Coupures de jokers",
      "cron-history-purge": "Ménage des journaux",
    },
    /** What the last run did, when it did something. */
    jobDone: {
      trophies: (n: number) => `${n} ${n === 1 ? "attribué" : "attribués"}`,
      wikidata: (n: number) => `${n} ${n === 1 ? "athlète relu" : "athlètes relus"}`,
      clubs: (n: number) => `${n} clubs`,
      "inactive-accounts": (n: number) => `${n} ${n === 1 ? "compte traité" : "comptes traités"}`,
      "push-notifications": (n: number) => `${n} ${n === 1 ? "envoyée" : "envoyées"}`,
      "manager-rounds": (n: number) => `${n} ${n === 1 ? "tour clos" : "tours clos"}`,
      "manager-lineup-carry-over": (n: number) =>
        `${n} ${n === 1 ? "compo reconduite" : "compos reconduites"}`,
      "joker-cuts": (n: number) => `${n} ${n === 1 ? "joker coupé" : "jokers coupés"}`,
    },
    neverRan: "Jamais lancée",
    failedRun: "en échec",
    lateRun: "en retard",
    ran: {
      minutes: (n: number) => (n <= 1 ? "À l'instant" : `Il y a ${n} min`),
      morning: (hour: string) => `Ce matin ${hour}`,
      today: (hour: string) => `Aujourd'hui ${hour}`,
      yesterday: (hour: string) => `Hier ${hour}`,
      date: (date: string, hour: string) => `${date} ${hour}`,
    },
    hour: (h: number, m: number) => (m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`),
    notifications: "Notifications",
    notificationsWeek: (sent: number, failed: number) =>
      `7 jours, ${sent} ${sent === 1 ? "envoyée" : "envoyées"}, ${failed} ${failed === 1 ? "ratée" : "ratées"}`,
    healthHelp: {
      github: "GitHub Actions ›",
      cron: "Supabase ›",
      sentry: "Sentry ›",
    },
  },
  adminList: {
    filters: "Filtres",
    selectAll: "Tout sélectionner sur la page",
    select: (label: string) => `Sélectionner ${label}`,
    selected: (count: number) => (count > 1 ? `${count} sélectionnés` : "1 sélectionné"),
    clearSelection: "Désélectionner",
    open: (label: string) => `Ouvrir ${label}`,
    close: "Fermer",
    range: (first: number, last: number, total: number) =>
      total === 0 ? "Aucune ligne" : `${first}–${last} sur ${total}`,
    previous: "Page précédente",
    next: "Page suivante",
    page: (page: number, count: number) => `Page ${page} sur ${count}`,
    undo: "Annuler",
    undone: "Action annulée.",
    cancel: "Annuler",
    loading: "Chargement…",
    empty: "Rien à afficher.",
    noMatch: "Aucun résultat pour cette recherche.",
    failed: "L'action n'a pas abouti. Réessaie.",
  },
  /** A cancelled final, as the players read it (#2302). */
  cancellation: {
    label: "annulée",
    /** The reason, without a full stop: « Orage ou météo », or as the admin wrote it. */
    why: ({ reason, note }: Cancellation): string =>
      reason === "other"
        ? (note ?? "").replace(/[.\s]+$/, "")
        : {
            weather: "Orage ou météo",
            no_finisher: "Aucun athlète classé",
            withdrawn: "Retirée du programme",
          }[reason],
    title: "Finale annulée",
    nobody: "Personne ne marque de points sur cette finale.",
    podium: "Ton podium",
    notCounted: "ne compte pas",
    jokerReturned: (name: string) => `Joker ${name} rendu`,
    jokerBack: (name: string) => `Ton joker ${name} est de retour`,
    jokerReplay: (league: string) => `Rejoue-le dans la ligue ${league}.`,
    jokerReplayed: (league: string) => `Tu l'as déjà rejoué dans la ligue ${league}.`,
    next: "Voir la prochaine finale",
  },
  /** The page of one event in the back-office: a checklist before the lock (#1302). */
  adminEvent: {
    back: "Soirées",
    settings: "Réglages de l'épreuve",
    /** « Ce soir 19:05 · Meeting de Paris · verrou à 19:00 ». */
    when: (evening: string, time: string, competition: string, lock: string) =>
      `${evening} ${time} · ${competition} · verrou à ${lock}`,
    lockIn: (days: number, hours: number, minutes: number) =>
      `Verrou dans ${days > 0 ? `${days} j` : hours > 0 ? `${hours} h` : `${Math.max(minutes, 1)} min`}`,
    locked: "Verrouillée",
    /** #1611: how many players predicted the event. */
    predictions: (count: number) => (count === 1 ? "1 prono" : `${count} pronos`),
    saved: "✓ Enregistré.",
    startList: {
      title: "Liste de départ",
      done: (n: number) => `✓ ${athletesCount(n)}`,
      missing: "! Liste vide",
      later: "Après le tour précédent",
      edit: "Modifier la liste",
    },
    odds: {
      title: "Cotes",
      count: (set: number, total: number) => `${set > 0 ? "✓" : "!"} ${set} sur ${total}`,
      later: "Après la liste",
      closed: "Fermées au verrou",
      intro:
        "Cotes suggérées à partir des meilleures perfs de la saison. Tu gardes le dernier mot.",
      apply: "Appliquer les suggestions",
      page: "Ouvrir la page des cotes",
    },
    frenchTrack: {
      title: "Prono FrenchTrack",
      done: "✓ Posé",
      missing: "! À poser",
      later: "Après la liste",
      none: "Pas posé",
      page: "Ouvrir la page FrenchTrack",
    },
    result: {
      title: "Résultat",
      later: "Au verrou",
      missing: "! À saisir",
      done: "✓ Saisi",
    },
    unavailable: "Pas chargé pour l'instant : ouvre la page de l'étape.",
    /** A final that did not take place (#2302). */
    cancellation: {
      open: "L'épreuve n'a pas eu lieu",
      title: "Annuler l'épreuve",
      /** « Perche hommes, 19:35 ». */
      subtitle: (event: string, time: string) => `${event}, ${time}`,
      why: "Pourquoi",
      reasons: {
        weather: "Orage ou météo",
        no_finisher: "Aucun classé",
        withdrawn: "Retirée du programme",
        other: "Autre motif",
      } satisfies Record<CancelReason, string>,
      note: "Motif, lu par les joueurs",
      noteHint: (max: number) => `${max} caractères au plus.`,
      effects: "Ce qui change",
      /** Each after its number, set apart. */
      effect: {
        players: (n: number) =>
          n <= 1
            ? "joueur a 0 point, son podium reste visible avec la mention « annulée »"
            : "joueurs ont 0 point, leur podium reste visible avec la mention « annulée »",
        jokers: (n: number) =>
          n <= 1 ? "joker rendu à son joueur" : "jokers rendus à leurs joueurs",
        teams: (n: number) =>
          n <= 1
            ? "équipe Manager fait entrer un remplaçant, comme pour un forfait"
            : "équipes Manager font entrer un remplaçant, comme pour un forfait",
      },
      pick: "Choisis un motif",
      cancelling: "Annulation en cours…",
      postponed: "Elle est reportée, changer l'heure",
      undoable: "Tu pourras la rétablir. Noté dans l'Historique.",
      cancelled: "Épreuve annulée",
      /** « 0 point pour les 219 joueurs, 34 jokers rendus. ». */
      summary: (players: number, jokers: number) =>
        `${
          players === 0
            ? "Aucun joueur ne l'avait pronostiquée"
            : players === 1
              ? "0 point pour le joueur qui l'a pronostiquée"
              : `0 point pour les ${players} joueurs`
        }, ${jokers} ${jokers <= 1 ? "joker rendu" : "jokers rendus"}.`,
      restore: "Rétablir l'épreuve",
      restoring: "Rétablissement en cours…",
      noResult: "Un résultat ne peut plus être saisi tant que l'épreuve est annulée.",
    },
    settingsNote:
      "Ces champs se bloquent au verrou. Après, seul « Corriger une erreur » les rouvre, avec un motif.",
    correct: "Corriger une erreur",
    reason: "Motif",
    reasonHint: "Obligatoire, 200 caractères au plus. Noté dans l'historique.",
  },
  adminCompetitions: {
    edit: "Modifier",
    editTitle: "Modifier la compétition",
    editSubmit: "Enregistrer les modifications",
    shiftEvents: "Décaler aussi les épreuves",
    shiftEventsHint: (n: number) =>
      n <= 1
        ? "Si la date de début change, l'épreuve suit, à la même heure ; son verrouillage aussi."
        : `Si la date de début change, les ${n} épreuves suivent, à la même heure ; leur verrouillage aussi.`,
    deleteTitle: "Supprimer la compétition",
    deleteHint:
      "Possible tant que personne n'a pronostiqué : ses épreuves, engagés et cotes partent avec elle.",
    deleteSubmit: (name: string) => `Supprimer « ${name} »`,
    editEventSubmit: "Enregistrer l'épreuve",
    deleteEvent: "Supprimer l'épreuve",
    deleteEventHint: "Possible tant que personne n'a pronostiqué cette épreuve.",
    needsFinal: "Pas de prono : ajoute la finale",
    /** Several next rounds and none chosen (#3048). */
    nextToChoose: "Tour suivant à choisir",
    challenge: "Défi",
    withoutChallenge: "Finales sans défi",
    allEvents: "Toutes les épreuves",
    title: "Compétitions",
    subtitle: "La prochaine par date est mise en avant sur l'accueil.",
    sections: "Sections du back-office",
    /** The ten entries of the menu (#2308); the pages they gather are its tabs (`section`). */
    entry: {
      todo: "À faire",
      competitions: "Compétitions",
      athletes: "Athlètes",
      players: "Joueurs",
      leagues: "Ligues",
      manager: "Manager",
      messages: "Messages",
      ideas: "Boîte à idées",
      rules: "Règles du jeu",
      admin: "Administration",
      test: "Outils de test",
    },
    todo: (count: number) => `${count} à traiter`,
    /** The name of each tab: three or four at most under an entry. */
    section: {
      dashboard: "Tableau de bord",
      results: "Soirées",
      competitions: "Compétitions",
      scale: "Barème",
      jokers: "Jokers",
      manager: "Manager",
      trophies: "Récompenses",
      athletes: "Athlètes",
      meetings: "Meetings",
      disciplines: "Disciplines",
      clubs: "Clubs",
      players: "Joueurs",
      leagues: "Ligues",
      community: "Annonces",
      push: "Push",
      funFacts: "Anecdotes",
      ideas: "Boîte à idées",
      team: "Équipe",
      history: "Historique",
      demoPlayers: "Outils de test",
    },
    /** The help line under each entry of the menu (#1291). */
    help: {
      todo: "Tableau de bord et soirées à saisir",
      competitions: "Épreuves, engagés et cotes",
      athletes: "Fiches, meetings et disciplines",
      players: "Comptes, signalements et clubs",
      leagues: "Ligues Pronos et Manager",
      manager: "Les ligues Manager",
      messages: "Annonces, sondages, push et anecdotes",
      ideas: "Les suggestions des joueurs",
      rules: "Barème, jokers et récompenses",
      admin: "Équipe et historique des actions",
      test: "Joueurs démo, préprod seulement",
    },
    create: "+ Nouvelle compétition",
    newTitle: "Nouvelle compétition",
    createSubmit: "Créer la compétition",
    featured: "★ À la une",
    makeFeatured: "Mettre à la une",
    /** Lets go of the forced competition: the nearest one is shown again (#1304). */
    releaseFeatured: "Revenir à l'automatique",
    createShort: "+ Nouvelle",
    search: "Chercher une compétition",
    searchSubmit: "Chercher",
    filtersButton: (n: number) => (n > 0 ? `Filtres · ${n}` : "Filtres"),
    removeFilter: (name: string) => `Retirer le filtre ${name}`,
    /** The state of a competition on its card (#1304). */
    state: {
      draft: "✎ Brouillon",
      live: (day: number) => `En cours · jour ${day}`,
      tonight: "Ce soir",
      soon: (days: number) => `J-${days}`,
      past: "Terminée",
    },
    counts: (events: number, entered: number) =>
      `${events} ${events <= 1 ? "épreuve" : "épreuves"} · ${entered} ${entered <= 1 ? "prono" : "pronos"}`,
    ready: (percent: number) => `Prête ${percent} %`,
    readyHint: "Finales avec liste de départ, cotes et prono FrenchTrack",
    /** A competition players do not see yet (#1305). */
    duplicate: {
      title: "Dupliquer la compétition",
      hint: "Crée un brouillon avec les mêmes dates, épreuves, horaires et athlètes engagés. Les listes de départ et les résultats ne sont pas copiés.",
      submit: "Dupliquer",
      pending: "Duplication en cours…",
      copyName: (name: string) => `${name} (copie)`,
    },
    draft: {
      chip: "✎ Brouillon",
      banner: "✎ Brouillon · les joueurs ne voient pas encore cette compétition.",
      hint: "Publie-la quand le programme est complet.",
      publish: "Publier la compétition",
      publishing: "Publication en cours…",
      published: "Compétition publiée : les joueurs la voient.",
    },
    list: { coming: "À venir", past: "Terminées" },
    none: "Aucune compétition.",
    /** The filters of the list (#647), kept in the address. */
    filters: {
      scope: "Portée",
      venue: "Lieu",
      level: "Niveau",
      status: "Statut",
      allFeminine: "Toutes",
      allMasculine: "Tous",
      scopes: { international: "Internationales", france: "France" },
      venues: { indoor: "Salle", outdoor: "Plein air" },
      statuses: { coming: "À venir", live: "En cours", past: "Terminées" },
      count: (n: number) => (n <= 1 ? `${n} compétition` : `${n} compétitions`),
      reset: "Réinitialiser",
      empty: "Aucune compétition ne correspond à ces filtres",
    },
    /** A competition level: the known ones by name, the others from their code. */
    level: (level: string) =>
      LEVEL_NAMES[level] ??
      level
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" "),
    scope: { international: "Internationale", france: "Française" },
    type: "Type",
    venueLabel: "Lieu",
    venue: { outdoor: "En plein air", indoor: "En salle" },
    /** The chip of an indoor competition (#642); nothing for outdoor. */
    indoorChip: "Salle",
    city: "Ville",
    startsOn: "Début",
    endsOn: "Fin",
    events: "épreuves",
    entered: "engagés",
    tabs: "Contenu de la compétition",
    programmeTab: "Programme",
    settingsTab: "Réglages",
    /** « À préparer en plus » (#2308): what a competition opens beyond its program. */
    extras: {
      title: "À préparer en plus",
      express: "Manager express",
      expressHelp: "Une soirée où chacun compose une équipe pour cette compétition.",
      pentathlon: "Pentathlon",
      pentathlonHelp: "Cinq questions sur le championnat, un classement à part.",
      nationalTeam: "Ma sélection",
      nationalTeamHelp: "Chacun choisit son équipe de France avant l'annonce officielle.",
      /** The state of a championship game on its line (#2339, #2342). */
      gameState: { new: "À créer", draft: "Brouillon", published: "Publié" },
    },
    dayEvents: (n: number) => (n === 1 ? "1 épreuve" : `${n} épreuves`),
    /** A folded day with results still to enter (#1663): the red badge. */
    dayToEnter: (n: number) => (n === 1 ? "1 résultat à saisir" : `${n} résultats à saisir`),
    /** A folded day whose events all have their result (#1663). */
    dayDone: (n: number) => (n === 1 ? "1 épreuve, corrigée" : `${n} épreuves, toutes corrigées`),
    athletesTab: (n: number) => `Engagés (${n})`,
    /** « Engagés » by event (#1306): day chips, a search, one folded row per event. */
    byEvent: "Par épreuve",
    byEventDays: "Jour",
    byEventSearch: "Chercher un nom ou une épreuve",
    byEventNone: "Aucun engagé ne correspond.",
    byEventEmpty: "Personne n'est encore engagé dans cette épreuve.",
    entrantsCount: (n: number) => (n === 1 ? "1 engagé" : `${n} engagés`),
    noEvent: "Aucune épreuve : ajoute la première ci-dessous.",
    entries: (n: number) => `${n} au départ`,
    addEvent: "+ Ajouter une épreuve",
    discipline: "Discipline",
    round: "Tour",
    localStart: "Horaire (heure de Paris)",
    timeHint: "Horaires en heure de Paris, quel que soit le pays de la compétition.",
    lock: "Verrouillage",
    lockBefore: (m: number) => (m === 0 ? "Au départ" : `${m} min avant`),
    /** An event already locked, in place of the lock list (#1207): « Verrouillée depuis le 5 juin à 20:30 ». */
    lockedSince: (iso: string) =>
      `Verrouillée depuis le ${new Date(iso).toLocaleString("fr-FR", {
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Paris",
      })}`,
    reopen: "Rouvrir les pronos",
    reopenHint:
      "Les joueurs pourront de nouveau pronostiquer jusqu'au nouveau verrouillage. Noté dans l'historique.",
    resultLocked: "Résultat saisi : les pronos ne rouvrent plus.",
    addEventSubmit: "Ajouter l'épreuve",
    timetable: {
      title: "Coller le programme",
      paste: "Programme (une épreuve par ligne)",
      placeholder: "25/06/2027\t20:35\t100 m\tFemmes\tFinale",
      hint: "Heure de Paris, discipline, catégorie (Femmes, Hommes, Mixte), tour (séries, demi, finale ; finale si absent). Copie les lignes depuis un tableur.",
      analyse: "Analyser le programme",
      empty: "Rien à lire : colle au moins une ligne.",
      summary: (ok: number, fix: number) =>
        `${ok} épreuve${ok > 1 ? "s" : ""} reconnue${ok > 1 ? "s" : ""}, ${fix} à corriger`,
      report: "Épreuves du programme",
      chooseDiscipline: "Choisir la discipline",
      problems: {
        UNKNOWN_DISCIPLINE: "Discipline inconnue : choisis-en une.",
        INVALID_TIME: "Horaire invalide : ligne ignorée.",
        UNKNOWN_GENDER: "Catégorie inconnue : ligne ignorée.",
        DUPLICATE: "Cette épreuve existe déjà : ligne ignorée.",
      },
      submit: (n: number) => `Créer ${n} épreuve${n > 1 ? "s" : ""}`,
      none: "Aucune épreuve à créer.",
      submitting: "Création en cours…",
    },
    /** The program read from the start list PDF (#2057): a preview, nothing created yet. */
    programPdf: {
      title: "Donner le PDF des listes de départ",
      intro:
        "Les épreuves, les engagés et les athlètes manquants sont préparés pour toi. Rien n'est créé avant ta confirmation.",
      file: "PDF des listes de départ",
      limits: "5 Mo et 50 pages au plus. Le fichier est lu, puis oublié.",
      read: "Lire le PDF",
      reading: "Lecture en cours…",
      pasteInstead: "Coller le texte des listes",
      pdfInstead: "Donner un PDF",
      paste: "Texte des listes de départ",
      readText: "Lire le texte",
      heading: "Lire le PDF",
      nothingCreated: "Rien n'est créé avant ta confirmation.",
      stats: {
        events: (n: number) => (n > 1 ? "épreuves" : "épreuve"),
        entries: (n: number) => (n > 1 ? "engagés" : "engagé"),
        toCreate: (n: number) => (n > 1 ? "athlètes à créer" : "athlète à créer"),
      },
      toSettle: "À régler",
      left: (n: number) => `reste ${n}`,
      zone: {
        title: "Heure de quelle ville ?",
        text: (event: string, stadium: string, city: string, paris: string) =>
          `Le PDF donne l'heure du stade. ${event} : ${stadium} à ${city}, ${paris} à Paris.`,
        textNoTime: "Le PDF donne l'heure du stade.",
        label: "Heure du PDF",
        search: "Chercher la ville du stade",
        searchHint: "Ostrava, São Paulo…",
        choose: "Choisis la ville du stade",
        none: "ville à choisir",
        noMatch: "Aucune ville trouvée : essaie la capitale du pays.",
        hint: "Le verrou des pronos en dépend : une heure de décalage, et on pourrait pronostiquer pendant la course.",
        confirm: (city: string) => `Oui, heure de ${city}`,
        done: (city: string) => `Heure de ${city}`,
        change: "Changer",
      },
      /** The PDF prints another day or another city than the competition's (#2984). */
      elsewhere: {
        title: "Est-ce le bon PDF ?",
        days: (printed: string, own: string) =>
          `Le PDF est daté du ${printed}, la compétition est du ${own}.`,
        and: " et du ",
        city: (printed: string, own: string) => `Le PDF dit ${printed}, la compétition dit ${own}.`,
        hint: "Un mauvais fichier crée un faux programme, avec de faux verrous.",
        other: "Non, un autre PDF",
        confirm: "Oui, c'est le bon",
        done: "PDF confirmé",
        change: "Changer",
      },
      cities: {
        "Europe/Paris": "Paris",
        "Europe/London": "Londres",
        "Europe/Lisbon": "Lisbonne",
        "Europe/Athens": "Athènes",
        "Africa/Casablanca": "Rabat",
        "Africa/Nairobi": "Nairobi",
        "Asia/Qatar": "Doha",
        "Asia/Shanghai": "Xiamen",
        "Asia/Tokyo": "Tokyo",
        "America/New_York": "New York",
        "America/Jamaica": "Kingston",
        "America/Los_Angeles": "Eugene",
        // Not offered first: only their French name differs from the zone's (#3345).
        "Europe/Brussels": "Bruxelles",
        "Europe/Copenhagen": "Copenhague",
        "Europe/Moscow": "Moscou",
        "Europe/Vienna": "Vienne",
        "Europe/Warsaw": "Varsovie",
        "Asia/Singapore": "Singapour",
      } as Record<string, string>,
      day: {
        title: "Quel jour ?",
        text: {
          printed: "Les jours sont lus dans le PDF. Vérifie-les.",
          times:
            "Le PDF ne dit pas quels jours de la compétition : l'app coupe là où les heures repartent en arrière.",
          none: "Le PDF ne dit pas quel jour de la compétition : choisis-le.",
        },
        run: (n: number, first: string, last: string) =>
          n === 1 ? `1 épreuve : ${first}` : `${n} épreuves, de ${first} à ${last}`,
        startsWith: (day: string) => `${day} commence par`,
        elsewhere: "Couper ailleurs",
        confirm: "C'est bon",
        done: "Jours confirmés",
        change: "Changer",
      },
      unknown: {
        title: "Discipline inconnue",
        text: (event: string, n: number) =>
          `${event}, ${n} engagé${n > 1 ? "s" : ""} : absente du catalogue. « Ajouter » ouvre la fiche de discipline, déjà remplie.`,
        ignore: "Ignorer l'épreuve",
        add: "Ajouter",
        ignored: (event: string) => `${event} : épreuve ignorée, avec ses athlètes.`,
        undo: "Reprendre",
      },
      noTime: {
        title: "Heure absente",
        text: (event: string) =>
          `${event} : le PDF ne donne pas d'heure. Ajoute l'épreuve à la main ou ignore-la.`,
      },
      repeated: {
        title: "Même épreuve plusieurs fois",
        text: (event: string, n: number) =>
          `${event} : ${n} finales dans le PDF, le jeu n'en garde qu'une. Laquelle ?`,
        keep: (title: string, time: string, n: number) =>
          `Garder « ${title} », ${time}, ${n} engagé${n > 1 ? "s" : ""}`,
        kept: (event: string, title: string, time: string) =>
          `${event} : « ${title} », ${time}, gardée. Le reste est laissé de côté.`,
        change: "Changer",
      },
      duplicate: {
        final: (event: string) =>
          `Création refusée : la finale ${event} existe déjà dans la compétition. Relis le PDF.`,
        athlete: (name: string, country: string) =>
          `Création refusée : ${name} (${country}) est déjà au catalogue. Relis le PDF.`,
        team: (team: string, country: string) =>
          `Création refusée : l'équipe ${team} (${country}) est déjà au catalogue. Relis le PDF.`,
        twice: (name: string) =>
          `Création refusée : ${name} est deux fois dans le PDF, avec deux pays ou deux orthographes. Avec « Coller le texte des listes », écris son nom et son pays de la même façon.`,
        mixed: (name: string) =>
          `Création refusée : un homme et une femme s'appellent ${name}, et le PDF ne dit pas lequel court la finale mixte. Avec « Coller le texte des listes », retire ce nom de la finale mixte, puis ajoute l'athlète à son départ à la main.`,
      },
      country: {
        title: "Pays inconnu",
        text: (name: string, event: string) =>
          `« ${name} », ${event} : l'app ne reconnaît pas ce pays. Choisis-le, ou laisse l'équipe de côté.`,
        athleteText: (name: string, code: string, event: string) =>
          `« ${name} », pays « ${code} », ${event} : l'app ne reconnaît pas ce pays. Vérifie le nom, puis choisis le pays, ou laisse l'athlète de côté.`,
        label: "Pays de l'équipe",
        athleteLabel: "Pays de l'athlète",
        choose: "Choisir un pays",
        skip: "Laisser l'équipe de côté",
        athleteSkip: "Laisser l'athlète de côté",
        chosen: (name: string, country: string) => `« ${name} » : ${country}.`,
        skipped: (name: string) => `« ${name} » laissée de côté.`,
        change: "Changer",
      },
      near: {
        title: "Nom presque reconnu",
        text: (name: string, country: string, event: string) =>
          `« ${name} », ${country}, ${event}, ressemble à :`,
        link: (name: string, country: string, sex: "F" | "M" | null) =>
          `Oui, ${name} (${withSex(country, sex)})`,
        other: "Non, un autre",
        linked: (name: string, to: string) => `« ${name} » relié à ${to}.`,
        created: (name: string) => `« ${name} » sera créé.`,
        change: "Changer",
      },
      marks: {
        title: "Marques du PDF",
        text: (n: number) =>
          n > 1
            ? `Le PDF donne ${n} marques meilleures que celles des fiches, ou absentes des fiches.`
            : "Le PDF donne une marque meilleure que celle de la fiche, ou absente de la fiche.",
        change: (kind: string, from: string | null, to: string) =>
          from ? `${kind} ${from} → ${to}` : `${kind} ${to} (aucun sur la fiche)`,
        more: (n: number) => (n > 1 ? `Voir les ${n} autres` : "Voir l'autre"),
        keep: "Garder les fiches",
        take: "Mettre à jour",
        kept: "Les fiches gardent leurs marques.",
        taken: (n: number) =>
          n > 1
            ? `${n} marques seront mises à jour avec le programme.`
            : "1 marque sera mise à jour avec le programme.",
      },
      warnings: {
        noEntry: (event: string) => `${event} : aucun engagé lu. Vérifie le PDF.`,
        unread: (events: string[]) =>
          `${events.length > 1 ? `${events.length} épreuves du PDF laissées` : "1 épreuve du PDF laissée"} de côté : ${events.join(", ")}. Si l'une compte pour le jeu, ajoute-la à la main.`,
        capitals: (names: string[]) =>
          `Tout en majuscules, prénom et nom impossibles à distinguer : ${names.join(", ")}. Corrige l'écriture sur la fiche après la création.`,
        unreadable: (event: string, round: string) =>
          `${event} : tour « ${round} » illisible, épreuve laissée de côté (jamais devinée).`,
        sameCountry: (event: string, countries: string) =>
          `${event} : deux équipes de ${countries} dans le PDF, une seule inscrite.`,
      },
      program: "Le programme",
      parisTime: "heure de Paris",
      dayTitle: (day: string, events: number, entries: number) =>
        `${day} : ${events} épreuve${events > 1 ? "s" : ""}, ${entries} engagé${entries > 1 ? "s" : ""}`,
      eventLine: (entries: number, toCreate: number) =>
        `finale, ${entries} engagé${entries > 1 ? "s" : ""}${toCreate > 0 ? `, ${toCreate} à créer` : ""}`,
      noTimeShort: "sans heure",
      status: {
        known: "reconnu",
        open: "à confirmer",
        new: "à créer",
        repeated: "en double",
        skipped: "laissée de côté",
      },
      toCreateList: (n: number) => `${n} athlète${n > 1 ? "s" : ""} à créer`,
      toCreateHint: "Absents de la base : créés avec le programme.",
      tooMany: {
        athletes: {
          title: "Trop d'athlètes nouveaux",
          text: (n: number, most: number) =>
            `${bigNumber(most)} au plus par import, ce PDF en crée ${bigNumber(n)}. Laisse des épreuves de côté (dans « Le programme », plus bas), crée, puis redonne le PDF pour elles.`,
        },
        finals: {
          title: "Trop d'épreuves",
          text: (n: number, most: number) =>
            `${bigNumber(most)} au plus par import, ce PDF en a ${bigNumber(n)}. Laisse des épreuves de côté (dans « Le programme », plus bas), crée, puis redonne le PDF pour elles.`,
        },
        entrants: {
          title: "Trop d'engagés dans une épreuve",
          text: (event: string, n: number, most: number) =>
            `${event} : ${bigNumber(n)} engagés, ${bigNumber(most)} au plus par épreuve. Ignore-la pour créer les autres, puis ajoute-la à la main avec ${bigNumber(most)} engagés au plus.`,
        },
      },
      pacers: (n: number) => `${n} meneur${n > 1 ? "s" : ""} d'allure écarté${n > 1 ? "s" : ""}`,
      pacersHint: "Notés PM ou PACE : on ne peut pas les pronostiquer.",
      skipped: (n: number) =>
        `${n} série${n > 1 ? "s" : ""}, demi-finale${n > 1 ? "s" : ""} et course${n > 1 ? "s" : ""} secondaire${n > 1 ? "s" : ""} laissée${n > 1 ? "s" : ""} de côté`,
      skippedHint: "Le jeu n'a que des finales à pronostiquer.",
      round: (round: string) => (/^[A-Z]$/.test(round) ? `course ${round}` : round),
      create: "Créer le programme",
      creating: "Création en cours…",
      remaining: (n: number) => `Encore ${n} point${n > 1 ? "s" : ""} à régler plus haut.`,
      ready: "Tout est réglé. Le serveur relit le fichier et refait chaque contrôle.",
      another: "Lire un autre PDF",
      update: {
        title: "Nouvelle version",
        intro: "Comparée au programme déjà créé. Rien ne change avant ta confirmation.",
        newcomers: (n: number) => (n > 1 ? "nouveaux engagés" : "nouvel engagé"),
        absents: (n: number) => (n > 1 ? "absents du PDF" : "absent du PDF"),
        moved: (n: number) => (n > 1 ? "horaires changés" : "horaire changé"),
        finals: (n: number) => (n > 1 ? "finales nouvelles" : "finale nouvelle"),
        finalsTitle: "Finales à créer",
        finalsHint:
          "Dans le PDF, pas dans ton programme (une finale supprimée revient ainsi). Sans réponse, elles sont créées.",
        finalLine: (time: string, entries: number) =>
          `${time}, ${entries} engagé${entries > 1 ? "s" : ""}`,
        decline: (event: string) => `Ne pas créer ${event}`,
        declined: (event: string) => `${event} ne sera pas créée : la remettre`,
        moreFinals: (n: number) => `Voir plus (${n})`,
        movedTitle: (event: string) => `${event} change d'heure`,
        movedDayTitle: (event: string) => `${event} change de jour`,
        movedText: (from: string, to: string) => `${from} devient ${to}. Le verrou suit.`,
        movedDayText: (from: string, to: string) =>
          `${from} devient ${to} (heure de Paris). Le verrou suit.`,
        keep: (from: string) => `Garder ${from}`,
        take: (to: string) => `Prendre ${to}`,
        kept: (event: string, from: string) => `${event} : on garde ${from}.`,
        taken: (event: string, to: string) => `${event} : passe à ${to}.`,
        absentsTitle: "Absents du nouveau PDF",
        absentsHint:
          "Personne n'est retiré tout seul. Sans réponse, on les garde. Un athlète dans un podium reste.",
        podiums: (n: number) =>
          n === 0 ? "aucun prono sur ce nom" : `dans le podium de ${n} joueur${n > 1 ? "s" : ""}`,
        remove: (name: string) => `Retirer ${name}`,
        removed: (name: string) => `${name} sera retiré : garder`,
        locked: (event: string) => `${event} est déjà verrouillée : elle ne change plus.`,
        submit: "Mettre à jour le programme",
      },
      done: {
        title: "Programme créé",
        summary: (created: number, updated: number, entries: number, athletes: number) =>
          [
            `${created} épreuve${created > 1 ? "s" : ""} créée${created > 1 ? "s" : ""}`,
            ...(updated > 0 ? [`${updated} mise${updated > 1 ? "s" : ""} à jour`] : []),
            `${entries} engagé${entries > 1 ? "s" : ""} ajouté${entries > 1 ? "s" : ""}`,
            `${athletes} athlète${athletes > 1 ? "s" : ""} créé${athletes > 1 ? "s" : ""}`,
          ].join(", "),
        lockHint: "Le verrou de chaque épreuve suit son heure, 5 minutes avant.",
        undo: "Tout annuler",
        undoing: "Annulation en cours…",
        undoHint:
          "Possible tant que personne n'a pronostiqué. Les fiches créées partent aussi, si rien d'autre ne s'en sert. Aussi dans l'Historique.",
      },
    },
    enter: "Engager",
    enterHint:
      "Les listes de départ se choisissent parmi les engagés (tous les athlètes de la discipline si aucun engagé ne la court). Un athlète absent ?",
    noAthlete: "Personne n'est engagé : cherche un athlète ci-dessus.",
    athletesList: "Athlètes engagés",
    withdraw: (name: string) => `Retirer ${name} de la compétition`,
    managerTitle: "Points Manager",
    managerAuto: "Auto",
    managerHint:
      "Calculés tout seuls après chaque résultat envoyé : barème World Athletics des titulaires et bonus sportifs de chaque équipe. En secours, relance le même calcul pour toute la compétition.",
    managerLastRun: (at: string, teams: number) =>
      `Dernier calcul : ${managerRunAt(at)} · ${teamsCount(teams)}.`,
    managerNeverRun: "Dernier calcul : aucun pour l'instant.",
    managerCompute: "Recalculer les points Manager",
    managerComputed: (n: number) =>
      `Points Manager recalculés : ${n} ${n <= 1 ? "participant" : "participants"}.`,
    recomputeTitle: "Tous les points",
    recomputeHint:
      "Recalcule les pronos de chaque finale qui a un résultat, dans l'ordre des horaires, puis les points Manager, avec le barème de la compétition. Si rien n'a été corrigé, les points restent les mêmes.",
    recomputeOpen: "Recalculer tous les points",
    recomputeConfirm:
      "Les classements de la compétition changent avec les nouveaux points. Recalculer ?",
    recomputeSubmit: "Oui, tout recalculer",
    recomputing: "Recalcul en cours…",
    recomputed: (n: number) =>
      `${n} ${n <= 1 ? "finale recalculée" : "finales recalculées"}, points Manager compris.`,
    oddsHint:
      "Cote les finales ouvertes qui ont une liste de départ et pas encore de cotes, d'après les SB (à défaut les PB) des engagés. Les finales déjà cotées ou verrouillées ne changent pas.",
    oddsApply: "Appliquer les cotes suggérées",
    oddsConfirm: "Oui, appliquer les cotes",
    oddsApplying: "Application en cours…",
    oddsApplied: (priced: number, withoutMark: number) =>
      `${priced} ${priced <= 1 ? "finale cotée" : "finales cotées"}${
        withoutMark > 0 ? `, ${withoutMark} sans marque à compléter` : ""
      }.`,
  },
  odds: {
    title: "Cotes",
    titleOf: (event: string) => `Cotes, ${event}`,
    intro:
      "Choisis les athlètes de la liste de départ à proposer, autant que tu veux, et donne une cote à chacun. Plus elle est basse, plus l'athlète est favori.",
    notice:
      "Les pronos s'ouvrent une fois les cotes enregistrées. Elles sont figées au verrouillage.",
    proposed: "Athlètes proposés",
    athlete: "Athlète",
    odds: "Cote",
    none: "Aucun athlète proposé : choisis-les dans la liste de départ ci-dessous.",
    oddsOf: (name: string) => `Cote de ${name}`,
    remove: (name: string) => `Retirer ${name} des athlètes proposés`,
    other: "Autre athlète",
    otherOdds: "Cote d'un autre athlète",
    rest: "Reste de la liste de départ",
    restEmpty: "Tous les athlètes de la liste de départ sont proposés.",
    propose: "Proposer",
    withoutMark: "Sans marque : donne sa cote toi-même",
    locked: "Épreuve verrouillée : les cotes ne changent plus.",
    noneLocked: "Aucune cote n'a été enregistrée avant le verrou.",
    rule: "Au moins un athlète ; une cote est un nombre positif (ex. 1,80). « Autre athlète » compte si un athlète hors de cette liste finit à la place pronostiquée.",
    count: (n: number) => (n <= 1 ? `${n} proposé` : `${n} proposés`),
    invalid: (name: string) => `La cote de « ${name} » doit être un nombre positif (ex. 1,80).`,
    save: "Enregistrer les cotes",
    suggested: "suggérée",
    suggestedNotice:
      "Cotes suggérées d'après les SB (à défaut les PB) : vérifie-les, corrige si besoin, puis enregistre.",
  },
  challenge: {
    title: "Battez FrenchTrack",
    seasonTitle: "Qui bat FrenchTrack le plus souvent ?",
    hidden: "Le prono de FrenchTrack est posé, dévoilé au verrouillage.",
    open: "FrenchTrack a posé son prono sur cette finale. Fais mieux que lui !",
    predict: "Faire mon prono",
    see: "Voir le défi",
    waiting: "Le prono de FrenchTrack est dévoilé. Verdict au résultat.",
    you: "Toi",
    frenchTrack: "FrenchTrack",
    yourPodium: "Ton podium",
    frenchTrackPodium: "Podium de FrenchTrack",
    points: pts,
    noPodium: "Pas de prono",
    verdict: {
      won: "Tu as battu FrenchTrack",
      lost: "FrenchTrack gagne",
      tie: "Égalité",
      no_prediction: "Tu n'avais pas de prono sur ce défi",
    },
    beaten: (percent: number) => `${percent} % des joueurs ont battu FrenchTrack`,
    share: "Partager",
    copied: "✓ Lien copié",
    shareText: (verdict: "won" | "lost" | "tie", event: string) =>
      verdict === "won"
        ? `J'ai battu FrenchTrack (${event}) ! Et toi ?`
        : verdict === "tie"
          ? `Égalité avec FrenchTrack (${event}). Et toi ?`
          : `FrenchTrack m'a battu (${event}). Et toi ?`,
    seasonLink: "Qui bat FrenchTrack le plus souvent ?",
    seasonIntro:
      "Une victoire quand tes points dépassent ceux de FrenchTrack sur un défi. À égalité de victoires, les points cumulés sur les défis départagent.",
    seasonEmpty: "Aucun défi calculé cette saison : rendez-vous sur la prochaine grande finale.",
    seasonBack: "Classement",
    wins: (wins: number, played: number) =>
      `${wins} ${wins <= 1 ? "victoire" : "victoires"} sur ${played} ${played <= 1 ? "défi" : "défis"}`,
    myPlace: (rank: number) => `Ta place : ${ordinal(rank)}`,
    notPlayed: "Tu n'as joué aucun défi cette saison.",
    admin: {
      link: "Battez FrenchTrack",
      title: (event: string) => `Battez FrenchTrack, ${event}`,
      intro:
        "Pose le podium de FrenchTrack sur une grande finale : l'épreuve devient un défi. Les joueurs le voient au verrouillage, et le comparent au leur au résultat.",
      place: (place: 1 | 2 | 3) => `${place}${place === 1 ? "re" : "e"} place`,
      choose: "Choisir un athlète",
      save: "Enregistrer le prono FrenchTrack",
      saving: "Enregistrement en cours…",
      remove: "Retirer le défi",
      removing: "Retrait en cours…",
      locked: "L'épreuve est verrouillée : le prono de FrenchTrack ne change plus.",
      none: "Pas de défi sur cette épreuve.",
      emptyStartList: "Saisis d'abord la liste de départ.",
    },
  },
  event: {
    back: "Compétitions",
    /** The round button of the header of an open event (game direction): the name says where it leads. */
    backLabel: "Retour aux compétitions",
    /** « Lundi 14 déc., finale à 20:40 », under the competition of an open event. */
    openWhen: (day: string, time: string) =>
      `${day.charAt(0).toUpperCase()}${day.slice(1)}, finale à ${time}`,
    combined: (n: number) => `Épreuve combinée, ${n} disciplines`,
    combinedNote: "Tu pronostiques le podium final, au total des points.",
    startList: "Liste de départ",
    startListEmpty: "La liste de départ n'est pas encore connue.",
    /** Says how the start list is ordered (#939). */
    startListOrder: "Par meilleure marque de la saison",
    podium: "Podium officiel",
    podiumEmpty: "Le résultat n'est pas encore connu.",
    podiumStep: (rank: number) => `Place ${rank}`,
    /** On a step nobody took (#2382). */
    emptyStep: "Personne",
    /** « Deux athlètes classées seulement : la 3e place ne rapporte rien. ». */
    incompletePodium: (ranked: number, empty: number[], gender: EventGender) => {
      const f = gender === "F" ? "e" : "";
      const who =
        ranked === 1 ? `Un${f} seul${f} athlète classé${f}` : `Deux athlètes classé${f}s seulement`;
      return `${who} : ${empty.length === 1 ? `la ${place(empty[0]!)} place ne rapporte rien` : `les ${namesFr(empty.map(place))} places ne rapportent rien`}.`;
    },
  },
  captcha: {
    label: "Vérification anti-robot",
    retry: "Réessayer",
  },
  signIn: {
    title: "Entre dans le jeu",
    bibMark: "???",
    bibWaiting: "Ton dossard t'attend",
    emailPlaceholder: "prenom@exemple.fr",
    step: "Étape 2 sur 2",
    subtitle:
      "Pas de mot de passe : on t'envoie un code par e-mail. Première fois ? Ton compte se crée tout seul.",
    /** Reminder of the event the visitor came from (« 100 m femmes »). */
    eventWaiting: (event: string) =>
      `Ton podium du ${event} t'attend. Encore une minute et tu le poses.`,
    emailLabel: "Ton e-mail",
    emailHint: "Jamais affiché aux autres joueurs.",
    send: "Recevoir mon code",
    sending: "Envoi…",
    perks: [
      "Gratuit, sans argent en jeu",
      "Ton profil en 30 secondes",
      "Un jeu du podcast FrenchTrack",
    ],
    codeTitle: "Regarde tes e-mails",
    codeIntroBefore: "Si l'adresse est bonne, un code à 6 chiffres arrive à",
    codeIntroAfter: ".",
    codeLabel: "Code reçu par e-mail",
    verify: "Me connecter",
    verifying: "Vérification…",
    linkTip: "Ou plus simple : ouvre le lien du message sur ce téléphone.",
    resend: "Renvoyer un code",
    resent: "Un nouveau code vient d'être envoyé.",
    changeEmail: "Autre e-mail",
    codeNote: "Pas reçu ? Regarde dans tes spams. Le code expire au bout de 10 minutes.",
    linkInvalid: "Ce lien ne fonctionne plus. Demande un nouveau code.",
  },
  account: {
    signIn: "Se connecter",
    myProfile: "Mon profil",
    backOffice: "Back-office",
  },
  band: {
    title: "Tes familles",
    animals: {
      lievre: "Lièvre",
      guepard: "Guépard",
      impala: "Impala",
      kangourou: "Kangourou",
      chat: "Chat",
      ours: "Ours",
      renard: "Renard",
    },
    families: {
      lievre: "Demi-fond et fond",
      guepard: "Sprint",
      impala: "Haies",
      kangourou: "Longueur et triple",
      chat: "Perche et hauteur",
      ours: "Lancers",
      renard: "Épreuves combinées",
    },
    noAnimal: "Pas encore d'animal",
    noAnimalHint:
      "Pas encore de point dans une famille cette saison. Un point marqué et son animal est à toi.",
    bestHint: "La famille où tu as marqué le plus de points cette saison.",
    toReach: (points: number, family: string, animal: string) =>
      `Encore ${pts(points)} en ${family.toLowerCase()} pour passer ${animal}`,
    metals: { gold: "d'or", silver: "d'argent", bronze: "de bronze" },
  },
  badges: {
    nostradamus: { name: "Nostradamus", counts: "Podiums parfaits" },
    chasseur: { name: "Chasseur", counts: "Vainqueurs trouvés" },
    flair: { name: "Flair", counts: "Coups de flair" },
    serie: { name: "Série", counts: "Épreuves de suite avec des points" },
    bleus: { name: "Bleus", counts: "Vainqueurs français trouvés" },
    fidele: { name: "Fidèle", counts: "Journées pronostiquées en entier" },
    foudre: { name: "Foudre", counts: "Sprint" },
    haies: { name: "Haies hautes", counts: "Haies" },
    train: { name: "Train d'enfer", counts: "Demi-fond et fond" },
    bond: { name: "Grand bond", counts: "Longueur et triple saut" },
    envol: { name: "Envol", counts: "Perche et hauteur" },
    force: { name: "Force tranquille", counts: "Lancers" },
    touche: { name: "Touche-à-tout", counts: "Épreuves combinées" },
  },
  badgeLevels: {
    name: { bronze: "Bronze", silver: "Argent", gold: "Or" },
    /** « pour le bronze », « vers l'argent »… */
    the: { bronze: "le bronze", silver: "l'argent", gold: "l'or" },
    /** « gagne le badge Foudre en argent » (#875). */
    in: { bronze: "en bronze", silver: "en argent", gold: "en or" },
  },
  /** The showcase of the season trophies (#822), one shelf per season. */
  trophies: {
    title: "Vitrine",
    season: (season: string) => `Saison ${season}`,
    count: (n: number) => `${n} trophée${n > 1 ? "s" : ""}`,
    empty:
      "Pas encore de trophée. Termine sur le podium d'une ligue d'au moins 4 joueurs pour poser ta première statuette.",
    managerDetail: (league: string) => `Manager, ${league}`,
    /** The celebration of the new trophies, full screen on the profile (#1135). */
    celebration: {
      label: "Nouveau trophée",
      badge: "Nouveau trophée !",
      counter: (index: number, total: number) => `${index} / ${total}`,
      step: (index: number, total: number) => `Trophée ${index} sur ${total}`,
      place: { gold: "1er", silver: "2e", bronze: "3e" },
      reason: {
        league: (place: string, league: string) => `${place} de ${league}`,
        manager: (place: string, league: string) => `${place} de ${league} (Manager)`,
        general: (place: string) => `Classement général : ${place}`,
        pentathlon: (place: string, competition: string) =>
          `${place} du pentathlon, ${competition}`,
        national_team: (place: string, competition: string) =>
          `${place} de Ma sélection, ${competition}`,
        chrono: (league: string) => `Meilleure soirée de ${league}`,
        record: (league: string) => `Record battu dans ${league}`,
        witness: "Devant le compte FrenchTrack",
      },
      tease: {
        general: "Le haut du classement, c'est chez toi.",
        league: "Le podium, c'est chez toi.",
        manager: "Quel flair de manager.",
        pentathlon: "Personne n'a mieux lu le championnat.",
        national_team: "Quel œil de sélectionneur.",
        chrono: "Quelle soirée !",
        record: "Le record a changé de mains.",
        witness: "Tu as battu la maison.",
      },
      next: "Suivant",
      last: "Poser dans ma vitrine",
      later: "Plus tard",
      saving: "… en cours",
      fresh: "Nouveau",
    },
    kinds: {
      general: { name: "Laurier", detail: "Classement général" },
      league: { name: "Ligue", detail: "Ligue de pronos" },
      manager: { name: "Lièvre", detail: "Ligue Manager" },
      pentathlon: { name: "Pentathlon", detail: "Grand championnat" },
      national_team: { name: "Sélection", detail: "Grand championnat" },
      chrono: { name: "Chrono figé", detail: "Meilleure soirée" },
      record: { name: "Record de ligue", detail: "Record battu" },
      witness: { name: "Témoin d'or", detail: "Devant le compte FrenchTrack" },
    },
    /** The place at the centre of the laurel (#856): 1st, top 3, top 10 of the general ranking. */
    laurelPlace: { gold: "1er", silver: "Top 3", bronze: "Top 10" },
    /** An empty slot of the latest shelf: its name, then what it takes (#856). */
    toWin: "À gagner",
    conditions: {
      general: "Finis dans le top 10 du classement général",
      chrono: "Marque le plus de points en une soirée d'une ligue",
      record: "Bats le record de points d'une ligue sur une compétition",
      witness: "Finis une compétition devant le compte FrenchTrack",
    },
  },
  seasonCard: {
    brand: "FRENCH TRACK PRONO",
    title: "Ma saison",
    points: ptsUnit,
    rank: (rank: number, players: number) =>
      `${ordinal(rank)} sur ${players} joueur${players > 1 ? "s" : ""}`,
    notRanked: "Pas encore classé",
    /** « GUÉPARD, SPRINT » under the medallion. */
    animal: (animal: string, family: string) => `${animal}, ${family}`.toLocaleUpperCase("fr"),
    /** The family line of the hare worn before any animal is won. */
    mascot: "Mascotte",
    bestShot: "MON MEILLEUR COUP",
    noBestShot: "À venir…",
    footer: "Pronostique les podiums d'athlé avec FrenchTrack",
    share: "Partager ma carte de saison",
    preparing: "Préparation de la carte…",
    error: "La carte n'a pas pu être créée. Réessaie dans un instant.",
    fileName: "ma-saison-french-track-prono.png",
    shareTitle: "Ma saison sur French Track Prono",
  },
  /** « Ma soirée » (#1353): the evening story card, « le dossard devant le tableau ». No emoji. */
  eveningCard: {
    title: "MA SOIRÉE",
    brand: "FRENCH TRACK PRONO",
    /** « Championnats de France, jeudi 13 août »; `day` is YYYY-MM-DD. */
    when: (competition: string | null, day: string) => {
      const date = new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Paris",
      });
      return competition ? `${competition}, ${date}` : date;
    },
    /** The total on the bib: « +23 », « 0 ». */
    total: (n: number) => (n > 0 ? `+${n}` : `${n}`),
    unit: "PTS",
    /**
     * « 3e de Les Pointes du Mardi, deux places de mieux qu'avant la soirée »; without a league,
     * « 57e au Général » (#2319).
     */
    place: (rank: number, league: string | null, rankBefore: number | null) => {
      const where = `${ordinal(rank)} ${league === null ? "au Général" : `de ${league}`}`;
      if (rankBefore === null) return where;
      const moved = rankBefore - rank;
      const places = (n: number) =>
        n === 1 ? "une place" : n === 2 ? "deux places" : `${n} places`;
      if (moved > 0) return `${where}, ${places(moved)} de mieux qu'avant la soirée`;
      if (moved < 0) return `${where}, ${places(-moved)} de moins qu'avant la soirée`;
      return `${where}, la même place qu'avant la soirée`;
    },
    /** A row of the board: « +12 », « 0 ». */
    points: (n: number) => (n > 0 ? `+${n}` : "0"),
    /** The last row of the board past five finals. */
    others: (n: number) => `${n} ${n <= 1 ? "autre finale" : "autres finales"}`,
    /** The joker tag of a row: its name, never its value, which changes (#1311). */
    joker: (joker: keyof typeof LEAGUE_JOKER_NAMES) =>
      LEAGUE_JOKER_NAMES[joker].toLocaleUpperCase("fr"),
    best: (event: string, points: number, perfect: boolean, double: boolean) =>
      `Meilleur coup : ${perfect ? `podium parfait au ${event}` : `${pts(points)} au ${event}`}${double ? ", avec le Double" : ""}.`,
    noBest: "Pas de point ce soir-là. La prochaine soirée sera la bonne.",
    share: "Partager ma soirée",
    preparing: "Préparation de la carte…",
    error: "La carte n'a pas pu être créée. Réessaie dans un instant.",
    fileName: "ma-soiree-french-track-prono.png",
    shareTitle: "Ma soirée sur French Track Prono",
  },
  /** The four images of an evening the admin publishes as stories (#2620). No emoji. */
  storyImages: {
    playersTitle: ["Le podium", "des joueurs"],
    beforeFinal: "avant la finale",
    /** Under the lanes; « le » or « la » follows the athletes of the final. */
    playersNote: (gender: "F" | "M" | "X") =>
      `Part des joueurs qui ${{ F: "la", M: "le", X: "les" }[gender]} mettent sur leur podium`,
    /** « Surprise au 1500 m », « Le podium de l'heptathlon », on two lines. */
    officialTitle: (discipline: string, surprise: boolean) =>
      surprise ? ["Surprise", atEvent(discipline)] : ["Le podium", ofEvent(discipline)],
    /** A step of the podium: « l'avaient 1er », « l'avaient 1re », « l'avaient 3e ». */
    had: (rank: number, gender: "F" | "M" | "X") =>
      `l'avaient ${rank === 1 ? (gender === "F" ? "1re" : "1er") : `${rank}e`}`,
    seen: "Les joueurs voyaient ce podium",
    perfect: (percent: number) =>
      `${percent}\u00a0% ${percent <= 1 ? "a" : "ont"} trouvé le podium parfait`,
    percent: (percent: number) => `${percent}\u00a0%`,
    beaten: (percent: number) => `des joueurs ${percent <= 1 ? "a" : "ont"} battu FrenchTrack`,
    /** The alternative text of the hundred spectators. */
    crowd: (percent: number) => `${percent} spectateurs allumés sur 100`,
    theirPodium: (event: string) => `Son podium ${atEvent(event)}`,
    pointsUnit: (points: number) => (points <= 1 ? "pt" : "pts"),
    recapTitle: ["La soirée", "en chiffres"],
    players: (n: number) => (n <= 1 ? "joueur" : "joueurs"),
    predictions: (n: number) => (n <= 1 ? "prono" : "pronos"),
    finals: (n: number) => (n <= 1 ? "finale" : "finales"),
    perfectPodiums: (n: number) => (n <= 1 ? "podium parfait" : "podiums parfaits"),
    bestGuessed: (event: string) => `Mieux devinée : ${event}`,
  },
  /** The back-office « Stories » page (#2618). No emoji. */
  adminStories: {
    title: "Stories",
    /** The link on an evening of « Soirées », and the way back there. */
    back: "Soirées",
    /** The way back to the page of the competition the admin came from. */
    backToCompetition: "Compétition",
    evening: "Soirée",
    chooseEvening: "Choisir une soirée",
    /** « Meeting de Rivemont, 8 janvier », « …, ce soir »; `day` is YYYY-MM-DD. */
    eveningOption: (
      competition: string,
      day: string,
      when: "yesterday" | "tonight" | "tomorrow" | "other",
    ) =>
      `${competition}, ${
        when === "other"
          ? parisDayMonth(new Date(`${day}T12:00:00Z`))
          : { yesterday: "hier soir", tonight: "ce soir", tomorrow: "demain" }[when]
      }`,
    noEvening: "Aucune soirée à raconter pour l'instant.",
    seeEvenings: "Voir les soirées",
    names: {
      pronos: "Le podium des joueurs",
      podium: "Le vrai podium",
      defi: "Battez FrenchTrack",
      bilan: "La soirée en chiffres",
    },
    /** Above the choice of the final, on an opened image. */
    hints: {
      pronos: "Finale proposée : la plus pronostiquée",
      podium: "Finale proposée : la plus grosse surprise",
      defi: "Défi de la soirée",
    },
    upcomingFinal: "finale à venir",
    finals: (n: number) => `${n} ${n <= 1 ? "finale" : "finales"}`,
    programme: (n: number) => `${n} ${n <= 1 ? "finale" : "finales"} au programme`,
    beforeLock: "Rien à publier avant le verrou des pronos, pour ne pas influencer les joueurs.",
    tapHint: "Touche un visuel pour changer de finale ou le partager seul.",
    /** Why an image waits: a title, then a sentence. */
    waits: {
      NOT_LOCKED: "Après le verrou",
      NO_RESULT: "Après la finale",
      NOT_SCORED: "Après le calcul",
      TOO_FEW_PREDICTIONS: "Pas assez de pronos",
      PODIUM_INCOMPLETE: "Podium incomplet",
      NO_CHALLENGE: "Pas de défi",
      CANCELLED: "Annulé",
      FINALS_LEFT: "Après la soirée",
    },
    lockAt: (lockAt: string) =>
      `Les pronos ferment le ${parisDayMonth(new Date(lockAt))} à ${parisHour(new Date(lockAt))}.`,
    noResult: (event: string) => `${event} : le résultat n'est pas encore saisi.`,
    notScored: (event: string) => `${event} : les points ne sont pas encore calculés.`,
    tooFew: (predictions: number, minimum: number) =>
      `${predictions} ${predictions <= 1 ? "joueur" : "joueurs"} sur cette finale, il en faut ${minimum}.`,
    tooFewOnEvening: (predictions: number, minimum: number) =>
      `${predictions} ${predictions <= 1 ? "prono" : "pronos"} sur la soirée, il en faut ${minimum}.`,
    podiumIncomplete: (event: string) => `${event} : moins de trois athlètes sont classés.`,
    noChallenge: "Aucun podium FrenchTrack posé ce soir-là.",
    cancelled: "Les finales de la soirée sont annulées.",
    finalsLeft: (n: number) => `Il reste ${n} ${n <= 1 ? "finale" : "finales"} à courir.`,
    open: (name: string) => `Ouvrir : ${name}`,
    preview: (name: string, event: string) => `${name}, ${event}`,
    loading: "Préparation…",
    loadError: "Ce visuel n'a pas pu être créé.",
    retry: "Réessayer",
    shareAll: (n: number) => (n <= 1 ? "Partager le visuel prêt" : `Partager les ${n} visuels`),
    share: "Partager",
    sharing: "Partage en cours…",
    download: "Télécharger",
    shareError: "Le partage n'a pas marché. Réessaie, ou télécharge les visuels un par un.",
    shareTitle: "French Track Prono",
    fileName: (day: string, visual: string) => `french-track-prono-${day}-${visual}.png`,
  },
  /** « Hier soir » (#805): the morning-after card on the home page. No emoji. */
  morningRecap: {
    title: "Hier soir",
    youWon: "Tu as gagné",
    /** The pill: « +23 pts ». */
    points: (n: number) => `+${n} ${n <= 1 ? "pt" : "pts"}`,
    zero: "0 pt",
    /** « 2e de Bureau Athlé, une place gagnée »; without a league, « 57e au Général » (#2319). */
    place: (rank: number, league: string | null, rankBefore: number | null) => {
      const where = `${ordinal(rank)} ${league === null ? "au Général" : `de ${league}`}`;
      if (rankBefore === null) return where;
      const moved = rankBefore - rank;
      const places = (n: number) => (n === 1 ? "une place" : `${n} places`);
      if (moved > 0) return `${where}, ${places(moved)} gagnée${moved > 1 ? "s" : ""}`;
      if (moved < 0) return `${where}, ${places(-moved)} perdue${-moved > 1 ? "s" : ""}`;
      return `${where}, même place qu'avant la soirée`;
    },
    detail: "Voir le détail",
    /** The kicker over the title: « Hier soir, Ligue de diamant de Rome ». */
    kicker: (competition: string | null) =>
      competition ? `Hier soir, ${competition}` : "Hier soir",
    /** The mini race on the tartan, for a screen reader (the text below says the same). */
    raceLabel: "Ta place dans la ligue, par rapport à celui de devant",
    /** « Inès Haies est à 21 pts devant toi. » */
    ahead: (pseudo: string, gap: number) =>
      `${pseudo} est à ${gap} ${gap <= 1 ? "pt" : "pts"} devant toi.`,
    bestShot: "Ton meilleur coup",
  },
  /** The « Mes pronos » space next to the game (#1347, #1445): to play, placed, scored. No emoji. */
  /** Who to replace on a podium of mine (#3050). */
  podiumGap,
  myPredictions: {
    title: "Mes pronos",
    railLabel: "Le jeu",
    rail: { competitions: "Compétitions", mine: "Mes pronos", athletes: "Athlètes" },
    /** The red dot on « Mes pronos », for a screen reader: the finals locking within 24 hours. */
    toDoCount: (n: number) => `${n} ${n <= 1 ? "finale" : "finales"} à pronostiquer dans les 24 h`,
    chipsLabel: "Mes pronos à afficher",
    chips: { todo: "À jouer", placed: "Posés", scored: "Corrigés" },
    /** The first chip of a player without a league (#1842): free predictions, tonight's. */
    chipTonight: "Ce soir",
    chipCount: (label: string, n: number) => `${label} ${n}`,
    unavailable: "Tes pronos ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    loading: "Chargement de tes pronos…",
    toDo: {
      /** The kicker of the evening card: « Ce soir, Lisbonne ». */
      eveningLabel: "La prochaine soirée",
      kicker: (day: string, competition: string) => `${day}, ${competition}`,
      left: (n: number) => `${n} ${n <= 1 ? "podium" : "podiums"} à faire`,
      /** The card of a player without a league (#1842): free predictions, no to-do count. */
      freeLeft: (n: number) => `${n} ${n <= 1 ? "finale ouverte" : "finales ouvertes"}`,
      freeHint:
        "Pronos libres : joue celles qui te tentent. Chaque podium compte au classement général.",
      freePlaced: (n: number) => `${n} ${n <= 1 ? "podium posé" : "podiums posés"}`,
      freeStart: "Choisir mes finales",
      forLeagues: (names: string[]) => `Pour tes ligues : ${shortLeagueNames(names)}`,
      outside: (n: number) =>
        `Hors de tes ligues : ${n} ${n <= 1 ? "finale ouverte" : "finales ouvertes"}, pour le général`,
      friendsTitle: "Joue aussi contre tes potes",
      createLeague: "Créer ma ligue",
      publicLeague: "Ligue publique",
      allPlaced: "Tout est posé",
      /** Every open final is placed, others wait for their rounds (#3145). */
      placedSoFar: "Posé pour l'instant",
      waiting: finalsWaiting,
      firstLock: (duration: string) => `Première fermeture dans ${duration}`,
      /** The ring, for a screen reader: « 2 podiums posés sur 6 ». */
      progress: (placed: number, total: number) =>
        `${placed} ${placed <= 1 ? "podium posé" : "podiums posés"} sur ${total}`,
      start: (n: number) => (n <= 1 ? "Faire mon podium" : `Faire mes ${n} podiums`),
      /** A line of the evening: « Finale 19:00, ferme dans 1 h 18 ». */
      finalAt: (hour: string, duration: string) => `Finale ${hour}, ferme dans ${duration}`,
      toDo: "À faire",
      placed: "Posé",
      placedLabel: "podium posé",
      toDoLabel: "podium à faire",
      /** A podium an athlete left (#3050). */
      toComplete: "À compléter",
      toCompleteLabel: "podium à compléter",
      gapsLabel: "Podiums à compléter",
      gapTitle: (event: string) => `${event} : podium incomplet`,
      gapsMore: (n: number) =>
        n <= 1 ? "1 autre podium à compléter" : `${n} autres podiums à compléter`,
      laterTitle: "Plus tard",
      finals: (n: number) => `${n} ${n <= 1 ? "finale" : "finales"}`,
      /** The days of a competition of « Plus tard »: « mar. 15 – mer. 16 déc. ». */
      days: (first: string, last: string) => (first === last ? first : `${first} – ${last}`),
      others: (competitions: number, finals: number) =>
        `${competitions} autres compétitions, ${finals} ${finals <= 1 ? "finale" : "finales"}`,
      /** Under the list: every open final stays playable, from the « Compétitions » tab (#1738). */
      allOpen: "Voir toutes les finales ouvertes",
      allOpenHint: "Toutes comptent au classement général.",
      empty: "Rien à jouer : tous tes podiums sont posés.",
      emptyWaiting: (n: number) => `Rien à jouer pour l'instant. ${finalsWaiting(n)}`,
      seeEvents: "Voir les épreuves",
    },
    /** In the event page, while chaining the evening (#1445). */
    chain: {
      next: "Finale suivante…",
      done: "Retour à mes pronos…",
    },
    placed: {
      empty: "Aucun prono en attente de résultat.",
      editableUntil: (hour: string) => `Modifiable jusqu'à ${hour}`,
      locked: "Verrouillé, en attente du résultat",
      edit: "Modifier",
      /** « Double joué, modifiable jusqu'à 19:45 ». */
      jokerUntil: (name: string, hour: string) => `${name} joué, modifiable jusqu'à ${hour}`,
      jokerLocked: (name: string) => `${name} joué, verrouillé, en attente du résultat`,
      /** A pick of the podium, for a screen reader: « 1er : Démo Gazelle ». */
      pick: (place: number, name: string) => `${ordinal(place)} : ${name}`,
    },
    scored: {
      competition: "Compétition",
      all: "Toutes",
      /** The sheet of the competition choice, like the other pickers (#2047). */
      sheetTitle: "Choisir une compétition",
      search: "Chercher une compétition",
      searchEmpty: "Aucune compétition ne correspond.",
      seasonLine: (season: string) => `Saison ${season}`,
      empty: "Pas encore de points : ils arrivent quand le résultat est saisi.",
      headline: {
        perfect: "Podium parfait",
        /** « 2 sur le podium, pas à la bonne marche ». */
        podium: (onPodium: number, exact: number) =>
          `${onPodium} sur le podium, ${
            exact === 0
              ? "pas à la bonne marche"
              : exact === onPodium
                ? "à la bonne marche"
                : `${exact} à la bonne marche`
          }`,
        none: "Personne sur le podium",
      },
      hitLabel: {
        exact: "bonne place",
        misplaced: "sur le podium, mauvaise place",
        missed: "absent du podium",
      },
      /** « Double joué : +24 pts dans ta ligue », or « Sabotage joué ». */
      joker: (name: string, points: number | null) =>
        points === null ? `${name} joué` : `${name} joué : ${gain(points)} dans ta ligue`,
      older: "Plus anciens",
      newer: "Plus récents",
    },
    other: "Autre athlète",
    /** The heading of an evening: « Ce soir, Meeting de Paris ». */
    evening: (day: string, competition: string | null) =>
      competition ? `${day}, ${competition}` : day,
    tonight: "Ce soir",
    lastNight: "Hier soir",
    tomorrow: "Demain",
    profileLink: "Voir tous mes pronos",
  },
  clubRanking: {
    title: "Classement des clubs",
    myClubTitle: "Ton club",
    myClubRank: (rank: number, clubs: number) => `${ordinal(rank)} sur ${clubs}`,
    average: (points: string) => `${points} pts de moyenne`,
    averageShort: "moy.",
    brings: (points: number) => `Tu en apportes ${points}`,
    notRanked: (name: string, min: number) =>
      `${name} n'est pas encore classé : il faut ${playersCount(min)} du club avec des points.`,
    addClub: "Ajoute ton club pour le faire grimper",
    empty: "Aucun club classé pour l'instant.",
    rank: (rank: number) => `${ordinal(rank)} :`,
    players: (n: number) => `${n} joueur${n > 1 ? "s" : ""}`,
    points: pts,
    membersOf: (name: string) => `Joueurs de ${name}`,
    between: (n: number) => `${n} ${n <= 1 ? "club" : "clubs"} entre le podium et le tien`,
    below: (n: number) => `${n} ${n <= 1 ? "club plus bas" : "clubs plus bas"}`,
    seeAll: "Voir tous les clubs",
    seeLess: "Voir moins de clubs",
    rule: (min: number) =>
      `Moyenne des points des joueurs du club, toutes compétitions, à partir de ${min} joueurs.`,
  },
  /** The ranking by family of the band (#1342): only the players who agreed appear in it. */
  familyRanking: {
    /** The animals in the plural: « chez les guépards ». */
    plural: {
      lievre: "lièvres",
      guepard: "guépards",
      impala: "impalas",
      kangourou: "kangourous",
      chat: "chats",
      ours: "ours",
      renard: "renards",
    },
    other: "＋ Autre famille",
    sheetTitle: "Voir une autre famille",
    sheetPlayers: (n: number) => `${n.toLocaleString("fr-FR")} ${n <= 1 ? "joueur" : "joueurs"}`,
    /** `scope`: « saison 2026-27 », or « toutes les saisons » (#1963). */
    context: (family: string, players: number, scope: string) =>
      `${family}, ${players.toLocaleString("fr-FR")} ${players <= 1 ? "joueur d'accord" : "joueurs d'accord"} pour apparaître, ${scope}`,
    name: (animal: string, family: string) => `${animal}, ${family}`,
    placeTitle: (plural: string, family: string) =>
      `Ta place chez les ${plural} (${family.toLowerCase()})`,
    notEnoughTitle: (plural: string) => `Pas encore assez de ${plural}`,
    notEnoughText: (min: number, players: number) =>
      `Le classement s'affiche à partir de ${min} joueurs. ${players <= 1 ? "Personne d'autre" : `Vous êtes ${players}`} pour l'instant : invite ton club !`,
    gauge: (players: number, min: number) => `${players} / ${min}`,
    gaugeLabel: (players: number, min: number) => `${players} joueurs d'accord sur ${min}`,
    invite: "Inviter mon club",
    inviteText:
      "Viens te mesurer aux athlètes de ta famille sur French Track Prono : pronostique les podiums de l'athlé !",
    inviteCopied: "Lien copié : colle-le dans le groupe de ton club.",
    reminder: "Tu cours ? Coche ta discipline pour te mesurer aux tiens.",
    notIn:
      "Tu n'apparais pas ici : coche ta discipline et active « Apparaître dans le classement de ma famille » dans ton profil.",
    reminderLink: "Choisir ma discipline",
    switchLabel: "Apparaître dans le classement de ma famille",
    switchOff: "Désactivé : tu n'apparais dans aucun classement de famille.",
    switchOn: (plurals: string[]) =>
      plurals.length === 0
        ? "Activé : tu apparais dans le classement des familles que tu coches."
        : `Activé : tu apparais chez les ${plurals.length === 1 ? plurals[0] : `${plurals.slice(0, -1).join(", les ")} et les ${plurals.at(-1)}`}.`,
    privacy:
      "Les autres voient seulement ton pseudo, ta famille et tes points. Jamais ton sexe ni le reste de ton profil. Tu peux couper à tout moment.",
  },
  /** The settings page (#1137): account, notifications and app, out of the profile. */
  settings: {
    title: "Réglages",
    open: "Réglages",
    profileTitle: "Profil",
    back: "Profil",
    account: "Compte",
    notifications: "Notifications",
    app: "Appli",
    pseudo: "Pseudo",
    outfit: "Ma tenue",
    outfitValue: (number: number) => `Dossard n° ${number}`,
    edit: "Modifier",
    club: "Club",
    clubValue: (name: string, validated: boolean) =>
      `${name}, ${validated ? "validé" : "à valider"}`,
    noClub: "Aucun club",
    change: "Changer",
    email: "E-mail",
    private: "privé",
    phone: "Notifications sur ce téléphone",
    reminders: "Mes rappels",
    disciplines: "Mes disciplines",
    disciplinesValue: (names: string[]) =>
      names.length === 0 ? "Aucune, privé" : `${names.join(", ")}, privé`,
    remindersSummary: (on: number, total: number) =>
      on === 0 ? "Tout est coupé" : on === total ? "Tout est allumé" : `${on} sur ${total} allumés`,
    install: "Installer l'appli",
    rules: "Règles du jeu",
    consents: "Mes consentements",
    replayTour: "Revoir la visite",
    privacy:
      "Ton e-mail, ton sexe et tes disciplines restent privés : ils n'apparaissent jamais dans l'application.",
    signOut: "Se déconnecter",
    signingOut: "Déconnexion en cours…",
    deleteLink: "Supprimer mon compte",
  },
  /** Personal bests (#1828): private, one per discipline, women and men together. Never « RP ». */
  personalBests: {
    title: "Mes PB",
    intro: "Ton meilleur score sur une finale, discipline par discipline. Toi seul les vois.",
    back: "Retour à Mon profil",
    empty:
      "Ton premier score dans une discipline devient ton PB. À toi de le battre à la finale suivante.",
    predict: "Pronostiquer",
    /** « Rabat, 31 mai 2026 »: where and when a PB was set. */
    where: (place: string, day: string) => `${place}, ${day}`,
    isNew: "Nouveau",
    newLabel: "nouveau PB",
    otherFamily: "Relais et autres",
    moreFamilies: (count: number) =>
      count === 1 ? "Voir l'autre famille" : `Voir les ${count} autres familles`,
    row: (discipline: string, points: number) => `${discipline}, PB ${pts(points)}`,
    /** The entry on « Mon profil ». */
    entry: "Mes PB",
    entrySummary: (count: number, latest: string) =>
      `${count} discipline${count > 1 ? "s" : ""}, le dernier au ${latest}`,
    entryEmpty: "Ton premier score dans une discipline devient ton PB.",
    /** The page of one discipline. */
    detailBack: "Retour à Mes PB",
    played: (count: number) =>
      `${count} finale${count > 1 ? "s" : ""} jouée${count > 1 ? "s" : ""}, femmes et hommes`,
    pb: "PB",
    sb: (season: string) => `SB, saison ${season}`,
    noSb: "Pas encore de finale cette saison.",
    lastFinals: "Tes dernières finales",
    more: "Voir plus",
    footnote: "Points du classement général, sans les jokers de ligue.",
    unknown: "Tu n'as pas encore de score sur une finale de cette discipline.",
    /** « PB ! » on the result of a final. */
    beaten: (points: number) => `${pts(points)}, PB !`,
    beatenBy: (gain: number, place: string, day: string) =>
      `${pts(gain)} de mieux qu'à ${place} le ${day}.`,
    seeMine: "Voir mes PB",
  },
  profile: {
    title: "Mon profil",
    season: "Saison",
    clubRanking: "Le classement de mon club",
    /** The athlete card and the three tabs of the profile showcase (#1138). */
    card: {
      outfit: "Changer de tenue",
      newPlayer: "Tu pars avec le lièvre. Marque un point et l'animal de l'épreuve est à toi.",
      share: "Partager ma carte",
      points: "points",
      rank: (rank: number) => ordinal(rank),
      outOf: (players: number) => `sur ${players.toLocaleString("fr-FR")} joueurs`,
      notRanked: "Pas encore classé",
    },
    tabsLabel: "Mon profil",
    tabs: { saison: "Saison", badges: "Badges", vitrine: "Vitrine" },
    unavailable: "Cette partie est momentanément indisponible.",
    account: "Compte",
    pseudo: "Pseudo",
    email: "E-mail",
    private: "Privé",
    badges: "Badges",
    familyBadges: "Tes familles",
    badgeLocked: "À débloquer",
    badgeLevel: (level: string) => `Niveau ${level}`,
    /** « 2 / 3 pour le bronze »: what the badge counts this season, and the next threshold. */
    badgeToNext: (current: number, target: number, level: string) =>
      `${current} sur ${target} pour ${level}`,
    badgeHeld: (level: string, count: string) => `${level}, ${count}`,
    badgeToUnlock: (current: number, target: number, family: boolean) =>
      family ? "À débloquer" : `À débloquer, ${current} sur ${target}`,
    nextBadgeTitle: "Ton prochain badge",
    playStyle: "Ta façon de jouer",
    nextBadge: (name: string, level: string, left: string) =>
      `${name} ${level.replace(/^l'/, "en ").replace(/^le /, "en ")} : encore ${left}`,
    allBadges: "Tous les badges sont en or !",
    /** « C'est quoi ? » under the animal: a sheet that explains the animal and the badges (#940). */
    help: {
      open: "C'est quoi ?",
      openLabel: "C'est quoi, l'animal et les badges ?",
      title: "L'animal et les badges",
      animalTitle: "Ton animal",
      animal:
        "Chaque famille d'épreuves a son animal. Ton premier point dans une famille te le donne pour de bon, et tu choisis celui que tu portes dans « Ma tenue ». Ta carte de profil montre ta famille la plus forte de la saison.",
      badgesTitle: "Les badges",
      badges:
        "Un badge récompense une façon de jouer (podiums parfaits, vainqueurs trouvés, journées pronostiquées en entier…) ou les points gagnés dans une famille. Chacun se gagne en bronze, puis en argent, puis en or, sur la saison.",
      next: "« Prochain » te montre le badge le plus proche et ce qu'il te reste à faire pour l'avoir.",
    },
    /** The hare celebrates a level won (#821), once. */
    celebrationTitle: "Le lièvre a une médaille pour toi !",
    celebrationLevel: (name: string, level: string) => `${name} : ${level}`,
    celebrationClose: "Super !",
    signOut: "Se déconnecter",
    signingOut: "Déconnexion en cours…",
    deleteLink: "Supprimer mon compte",
    myStats: "Tes chiffres",
    stat: {
      predictions: "pronos",
      perfect: "podiums parfaits",
      winners: "vainqueurs",
      streak: "meilleure série",
    },
    mySeason: "Ta saison",
    /** « Ma saison » (#1279): the cumulative points, a point per computed event. */
    curveView: {
      you: "Toi",
      average: (average: number) => `Moyenne des joueurs, ${pts(average)}`,
      total: (n: number) => pts(n),
      since: (events: number, date: string) => `en ${eventsCount(events)} depuis le ${date}`,
      lastEvening: (n: number) => `+${gain(n)}, dernière soirée`,
      chart: (events: number, total: number) =>
        `Points cumulés : de 0 à ${total} en ${eventsCount(events)}. Choisis un point pour le détail.`,
      pointLabel: (name: string, date: string, points: number, total: number) =>
        `${name}, ${date} : ${gain(points)}, total ${pts(total)}`,
      date: (iso: string) =>
        new Date(iso).toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "short",
          timeZone: "Europe/Paris",
        }),
      detailTotal: (date: string, total: number) => `${date}, Total ${pts(total)}`,
      nothing: "Rien cette fois : un palier plat.",
      reason: {
        perfect: "Podium parfait",
        winner: "Le vainqueur",
        second: "Le 2e",
        third: "Le 3e",
        onPodium: "Un athlète sur le podium",
        flair: "Coup de flair",
        odds: "Un outsider bien vu",
        mark: "Performance juste",
      },
      help: "Chaque point = une épreuve corrigée. Plus ça monte, plus tu marques ; un palier plat = 0 pt. Touche un point pour le détail.",
      emptyBody: "Ta courbe démarre après ta première épreuve corrigée…",
      emptyAction: "Faire mon premier prono",
    },
    bestShot: "Ton meilleur coup",
    bestPerfect: (event: string) => `Podium parfait au ${event}`,
    bestEvent: (event: string) => `${event}`,
    bestOdds: (odds: string) => `Avec une cote à ${odds}`,
    bestPoints: (n: number) => `+${pts(n)}`,
    noBestShot: "Ton meilleur coup apparaîtra ici après ta première épreuve calculée.",
    /** A profile before the first computed event (#799): one card, not a wall of empty boxes. */
    start: {
      title: "Ton premier prono",
      body: "Trois athlètes à placer, une minute suffit.",
      waitingTitle: "Tes stats arrivent bientôt",
      waiting: (n: number) =>
        `${n} ${n <= 1 ? "prono enregistré" : "pronos enregistrés"} : tes stats apparaissent après ta première épreuve calculée.`,
      /** « Faire mon podium du 200 m »; a discipline without a distance follows a colon. */
      playDiscipline: (discipline: string) =>
        `Faire mon podium ${/^\d/.test(discipline) ? "du" : ":"} ${discipline}`,
      browse: "Voir les compétitions",
    },
  },
  notFound: {
    title: "Page introuvable",
    body: "Cette adresse ne mène nulle part. Le lien est peut-être ancien ou mal recopié.",
    home: "Retour à l'accueil",
  },
  globalError: {
    title: "Oups, la page est tombée",
    body: "Une erreur nous empêche de l'afficher. On est prévenus ; réessaie dans un instant.",
    reload: "Réessayer",
    reloading: "Chargement en cours…",
  },
  newVersion: {
    title: "Une nouvelle version est en ligne",
    body: "Ta dernière action n'a pas été enregistrée. Recharge la page, puis refais-la.",
    reload: "Recharger la page",
    reloading: "Chargement en cours…",
  },
  notifications: {
    title: "Notifications",
    description:
      "Un rappel groupé avant le verrouillage des finales pas encore pronostiquées, et le récap de ta soirée. Règle-les dans « Mes rappels ».",
    turnOn: "Activer sur cet appareil",
    turnOff: "Désactiver sur cet appareil",
    on: "Activées sur cet appareil.",
    denied: "Ton navigateur bloque les notifications de ce site : autorise-les dans ses réglages.",
    unsupported:
      "Ton navigateur ne gère pas les notifications. Sur iPhone, ajoute d'abord l'appli à l'écran d'accueil.",
    failed: "Les notifications n'ont pas pu être activées. Réessaie dans un instant.",
  },
  reminders: {
    link: "Mes rappels",
    title: "Mes rappels",
    subtitle: "Ce que tu reçois, quand, et quand on te laisse tranquille.",
    families: "Ce que je reçois",
    family: {
      forgotten: {
        label: "Pronos oubliés",
        hint: "Un seul message pour les finales de la soirée encore sans podium, et un si un athlète de ton podium est forfait.",
      },
      eveningResults: {
        label: "Résultats du soir",
        hint: "Un récap quand tous les résultats de ta soirée sont tombés.",
      },
      manager: {
        label: "Manager",
        hint: "Fin de tour du mercato, alignement à valider, duel terminé.",
      },
      league: {
        label: "Ma ligue",
        hint: "Quand d'autres réagissent à tes moments dans le fil de tes ligues.",
      },
      trashTalk: {
        label: "Chambrage",
        hint: "Un ami te double, tu finis lanterne rouge… Au plus un message par soirée.",
      },
      frenchtrack: {
        label: "FrenchTrack",
        hint: "Les nouveautés de FrenchTrack, et tes idées quand elles sont faites.",
      },
    },
    lead: "Prévenir avant le verrou",
    leadHint: "Pour « Pronos oubliés ». Au plus un message par soirée.",
    leadOption: (minutes: number) => (minutes < 60 ? `${minutes} min` : `${minutes / 60} h`),
    save: "Enregistrer mes rappels",
    saving: "Enregistrement…",
    saved: "Tes rappels sont enregistrés.",
    back: "Retour aux réglages",
  },
  /** An animal just won (#2586): one screen for all those won since the last visit. */
  animalUnlock: {
    title: (animals: Animal[]) =>
      animals.length === 1
        ? `${capitalize(THE_ANIMAL[animals[0]!])} est à toi`
        : `${animals.length} animaux sont à toi`,
    reason: (animal: Animal, discipline: string, gender: keyof typeof GENDER) =>
      `Premier point ${IN_FAMILY[animal]}, avec ton prono\u00a0: ${eventLabel(discipline, GENDER[gender])}.`,
    count: (owned: number) => `${owned} animaux sur 7 dans ta bande.`,
    choose: "Lequel veux-tu porter ?",
    wear: "Le porter",
    wearing: "Enregistrement en cours…",
    keep: (animal: Animal) => `Garder ${THE_ANIMAL[animal]}`,
    worn: (animal: Animal) => `Tu portes maintenant ${THE_ANIMAL[animal]}.`,
  },
  /** « Ma tenue » (#2581). */
  outfit: {
    title: "Ma tenue",
    back: "Retour au profil",
    random: "Au hasard",
    tabsLabel: "Ce que tu changes",
    tabs: { singlet: "Maillot", animal: "Animal", number: "Numéro", accessory: "Accessoire" },
    patterns: { plain: "Uni", band: "Bande", diag: "Écharpe", side: "Côtés" },
    patternsLabel: "Motif du maillot",
    color: "Couleur du maillot",
    patternColor: "Couleur du motif",
    combinations: "Six couleurs, quatre motifs : 96 maillots possibles.",
    animalsHint: "Un point marqué dans une famille et son animal est à toi.",
    lockedAnimal: (animal: string) => `${animal}, à gagner`,
    howToAnimal: (animal: string, family: string) =>
      `${animal} : marque un point en ${family.toLowerCase()} et cet animal est à toi.`,
    accessories: { none: "Rien", headband: "Bandeau", glasses: "Lunettes", laurel: "Laurier" },
    lockedLaurel: "Laurier, à gagner",
    howToLaurel: "Le laurier se gagne : il faut finir premier d'une ligue d'au moins 4 joueurs.",
    seenAs: "Vu au classement",
    save: "Enregistrer",
    saving: "Enregistrement en cours…",
    saved: "Ta tenue est enregistrée.",
    unsaved: "Pas encore enregistrée.",
    restored: "Voici ton choix pas encore enregistré.",
    discard: "Annuler ce choix",
  },
  editProfile: {
    title: "Pseudo et club",
    subtitle: "Ce que les autres joueurs voient de toi. Les changements s'affichent en direct.",
    link: "Modifier mon profil",
    back: "Retour",
    cancelEdit: "Annuler",
    previewLabel: "Aperçu de ton athlète",
    emptyPseudo: "…",
    identityCard: "Identité",
    pseudoLabel: "Pseudo",
    clubCard: "Club",
    clubValidated: "✓ Club validé",
    privateTitle: "Privé : sexe et disciplines",
    privateHint:
      "Sert à te proposer tes épreuves en premier. Ce que tu pratiques reste privé, sauf si tu choisis d'apparaître dans le classement de ta famille.",
    privateNone: "Rien de renseigné",
    privateSummary: (parts: string[]) => parts.join(", "),
    save: "Enregistrer",
    saving: "Enregistrement…",
    saved: "Ton profil est à jour.",
    cancel: "Retour aux réglages",
    club: "Club",
    noClub: "Aucun club",
    toValidate: "à valider",
  },
  changeEmail: {
    title: "Changer d'e-mail",
    current: (email: string) => `Tu te connectes avec ${email}.`,
    link: "Changer",
    emailLabel: "Ta nouvelle adresse",
    emailHint:
      "On envoie un code à ton adresse actuelle et un autre à la nouvelle. Ton adresse ne change qu'une fois les deux codes saisis.",
    noOldAccess: "Plus accès à ton adresse actuelle ? Écris-nous, on t'aide.",
    contactLabel: "Écrire au contact",
    contactHref: `mailto:${CONTACT_EMAIL}`,
    send: "Recevoir les codes",
    sending: "Envoi…",
    sentOld: (email: string) =>
      `Étape 1 sur 2 : saisis le code envoyé à ton adresse actuelle, ${email} (valable 10 minutes).`,
    oldCodeLabel: "Code reçu sur ton adresse actuelle",
    next: "Valider ce code",
    sentNew: (email: string) =>
      `Étape 2 sur 2 : saisis maintenant le code envoyé à ta nouvelle adresse, ${email}.`,
    newCodeLabel: "Code reçu sur ta nouvelle adresse",
    confirm: "Confirmer ma nouvelle adresse",
    confirming: "Vérification…",
    done: "Ta nouvelle adresse est enregistrée : utilise-la pour te connecter.",
  },
  deleteAccount: {
    title: "Supprimer mon compte",
    subtitle: "C'est définitif.",
    whatGoes:
      "Ton profil, tes pronos, tes points, tes réactions et tes ligues disparaissent. Une ligue que tu as créée passe au membre le plus ancien, ou disparaît si tu y es seul.",
    confirmLabel: "Je comprends que c'est définitif",
    submit: "Supprimer définitivement",
    submitting: "Suppression…",
    cancel: "Garder mon compte",
    connectionLost:
      "Réseau coupé : on ne sait pas si ton compte est supprimé. Réessaie : si on te demande de te connecter, c'est qu'il l'est déjà.",
    done: "Ton compte est supprimé. Merci d'avoir joué !",
    home: "Retour à l'accueil",
  },
  bib: {
    legend: "Ta tenue",
    numberLabel: "Numéro",
    numberHint: "De 0 à 999. Plusieurs joueurs peuvent avoir le même.",
    colorLabel: "Couleur du maillot",
    colors: {
      blue: "Bleu",
      red: "Rouge",
      gold: "Or",
      green: "Vert",
      white: "Blanc",
      night: "Nuit",
    },
  },
  welcome: {
    title: "Bienvenue !",
    subtitle: "Choisis comment les autres joueurs te verront. C'est tout.",
    pseudoLabel: "Ton pseudo",
    pseudoHint:
      "2 à 24 caractères : lettres, chiffres, espace, _ - . Visible par les autres joueurs.",
    ageLabel: "J'ai 15 ans ou plus",
    ageHint: "Obligatoire pour jouer.",
    sexLabel: "Tu es (facultatif)",
    sexF: "Femme",
    sexM: "Homme",
    sexNone: "Je préfère ne pas le dire",
    disciplinesLabel: "Tes disciplines (facultatif)",
    disciplinesHint: "Coche celles que tu pratiques, autant que tu veux. Visible par toi seul.",
    submit: "C'est parti : mon premier prono",
    submitting: "Création…",
    later: "Ton club et tes disciplines : plus tard, depuis ton profil.",
    tickBoth: "Coche les deux cases pour continuer.",
    privacyNote:
      "On garde seulement ce qu'il faut pour jouer. Pas de pub, pas de revente de tes données. Tu pourras tout supprimer depuis Réglages › Compte.",
  },
  /** « Une idée pour l'app ? », « Mes suggestions » and the « Boîte à idées » (#1349). */
  suggestions: {
    title: "Une idée pour l'app ?",
    backToSettings: "Retour aux réglages",
    back: "Retour",
    intro: "Une envie, un bug, un truc qui t'agace : dis-le-nous, on lit tout.",
    kindLegend: "C'est…",
    kind: { idea: "Idée", bug: "Bug", other: "Autre" },
    message: "Ton message",
    placeholder: {
      idea: "Ex. : voir les pronos de ma ligue après le verrou.",
      bug: "Ce que tu faisais, et ce qui s'est passé.",
      other: "Dis-nous tout.",
    },
    kindGroup: "Type de message",
    tooShort: "Écris au moins 10 caractères, pour qu'on comprenne.",
    pageNames: {
      home: "L'accueil",
      leagues: "Tes ligues",
      league: "La page d'une ligue",
      event: "Une épreuve",
      competitions: "Les compétitions",
      competition: "Une compétition",
      leaderboard: "Le classement",
      predictions: "Tes pronos",
      points: "Tes points",
      athletes: "Les athlètes",
      athlete: "La fiche d'un athlète",
      manager: "Le Manager",
      rules: "Les règles",
      profile: "Ton profil",
      settings: "Tes réglages",
      community: "La communauté",
      other: "Une autre page",
    },
    pageChange: "Changer",
    noPersonalData: "N'écris pas d'informations personnelles.",
    counter: (n: number, max: number) =>
      `${n.toLocaleString("fr-FR")} / ${max.toLocaleString("fr-FR")}`,
    counterLabel: (left: number) =>
      left <= 1 ? `${left} caractère restant` : `${left} caractères restants`,
    page: "Page concernée",
    pageHint: "Remplie toute seule, tu peux la changer.",
    limit: {
      title: "Reviens demain",
      text: "Tu as envoyé 5 messages aujourd'hui, c'est le maximum. Reviens demain, on lit déjà ceux-là.",
      see: "Voir mes suggestions",
    },
    send: "Envoyer",
    sending: "Envoi en cours…",
    mine: (n: number) => `Mes suggestions (${n})`,
    thanks: {
      title: "Merci, c'est parti !",
      text: "On lit tout. Suis ton message ici, on te prévient quand c'est fait.",
      see: "Voir mes suggestions",
      another: "Envoyer autre chose",
    },
    list: {
      title: "Mes suggestions",
      back: "Une idée pour l'app ?",
      summary: (sent: number, left: number) =>
        `${sent} ${sent <= 1 ? "envoyée" : "envoyées"}, ${
          left === 0
            ? "plus d'envoi possible aujourd'hui"
            : `tu peux encore en envoyer ${left} aujourd'hui`
        }`,
      empty: "Tu n'as encore rien proposé. Une idée, un bug ? On t'écoute.",
      sentOn: (at: Date) =>
        new Intl.DateTimeFormat("fr-FR", {
          day: "numeric",
          month: "short",
          timeZone: "Europe/Paris",
        }).format(at),
      reply: "Réponse de l'équipe FrenchTrack",
      propose: "Proposer une idée",
      more: "Voir plus",
      step: (label: string) => `Étape : ${label}`,
      track: "Avancement de la suggestion",
      unavailable: "Tes suggestions n'ont pas pu être chargées. Réessaie dans un instant.",
    },
    status: {
      received: "Reçue",
      studying: "À l'étude",
      planned: "Prévue",
      done: "Faite",
      declined: "Pas pour l'instant",
    },
    /** The entries: Réglages › Appli, the footer, the end of the welcome tour. */
    settingsEntry: "Une idée pour l'app ?",
    footerEntry: "Une idée pour l'app ? Dis-le-nous",
    tourEntry: "Une idée pour l'app ? Dis-le-nous",
  },
  adminSuggestions: {
    title: "Boîte à idées",
    todo: (n: number) => `À faire ${n}`,
    shown: (n: number) => (n <= 1 ? `${n} suggestion` : `${n} suggestions`),
    filters: "Filtrer les suggestions",
    kind: "Type",
    status: "Statut",
    allKinds: "Tous",
    allStatuses: "Tous",
    statusOption: (label: string, n: number) => `${label} (${n})`,
    apply: "Filtrer",
    empty: "Aucune suggestion pour ces filtres.",
    unknownAuthor: "Compte supprimé",
    age: (at: Date, now: Date) => {
      const minutes = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));
      if (minutes < 60) return `il y a ${Math.max(1, minutes)} min`;
      const hours = Math.round(minutes / 60);
      if (hours < 24) return `il y a ${hours} h`;
      const days = Math.round(hours / 24);
      return days <= 1 ? "hier" : `il y a ${days} jours`;
    },
    page: (page: string) => `Page : ${page}`,
    newStatus: "Nouveau statut",
    reply: "Réponse au joueur (facultatif, 280 car.)",
    save: "Enregistrer",
    saving: "Enregistrement…",
    saved: "Statut enregistré.",
    footnote:
      "Chaque changement de statut est tracé dans l'Historique. Passer en « Faite » envoie une notification à l'auteur.",
  },
  /** Consent to the terms of use and the privacy policy (#1341). */
  consent: {
    /** « J'ai lu et j'accepte les [conditions d'utilisation] et la [politique de confidentialité]. » */
    termsBefore: "J'ai lu et j'accepte les ",
    termsLink: "conditions d'utilisation",
    termsBetween: " et la ",
    privacyLink: "politique de confidentialité",
    termsAfter: ".",
    opensNewTab: (name: string) => `${name} (nouvel onglet)`,
    /** The version of a text is the day it changed (YYYY-MM-DD). */
    versionDate: (version: string) =>
      new Date(`${version}T12:00:00Z`).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    /**
     * What changed in each version, shown on « Nos règles ont changé ». Add the lines of a new
     * version here when CURRENT_VERSIONS changes (src/domain/consent.ts).
     */
    changes: {
      "2026-12-27": [
        "Ta tenue (maillot, animal, numéro, accessoire) est visible des autres joueurs, comme ton pseudo.",
      ],
      "2026-12-26": [
        "Suspension : l'équipe peut t'avertir, ou suspendre ton compte 7 jours, 30 jours ou sans date de fin.",
        "Pendant une suspension, tu ne peux plus jouer ni rejoindre de ligue. Tu vois toujours le motif.",
        "Notifications de l'équipe : on compte combien sont ouvertes, sans garder qui les a ouvertes.",
      ],
      "2026-12-06": [
        "Nouvelles conditions d'utilisation : les règles du jeu, des fils et du chambrage, noir sur blanc.",
        "Ton accord est gardé avec sa date, visible dans Réglages › Compte › Mes consentements.",
        "Toujours pas de pub ni de mesure d'audience : seul le cookie de connexion est utilisé.",
      ],
    } as Record<string, readonly string[] | undefined>,
    rulesChanged: {
      title: "Nos règles ont changé",
      intro: "Avant de reprendre tes pronos, jette un œil à ce qui bouge. C'est court, promis.",
      changesTitle: (date: string) => `Ce qui change, version du ${date}`,
      accept: "J'ai lu et j'accepte les nouvelles règles.",
      submit: "J'accepte et je joue",
      submitting: "Enregistrement…",
      refuse: "Je refuse : supprimer mon compte",
    },
    mine: {
      back: "Réglages",
      title: "Mes consentements",
      intro: "Ce que tu as accepté, et quand. On ne peut ni le modifier ni l'effacer à ta place.",
      terms: "Conditions d'utilisation",
      privacy: "Politique de confidentialité",
      read: "Lire",
      /** « Acceptées le 6 décembre 2026 à 10 h 40 », in Paris time. */
      acceptedOn: (text: "terms" | "privacy", at: Date) => {
        const date = at.toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "Europe/Paris",
        });
        const [hour, minute] = at
          .toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Europe/Paris",
          })
          .split(":");
        return `${text === "terms" ? "Acceptées" : "Acceptée"} le ${date} à ${Number(hour)} h ${minute}`;
      },
      never: (text: "terms" | "privacy") =>
        text === "terms" ? "Pas encore acceptées" : "Pas encore acceptée",
      upToDate: "À jour",
      newVersion: "Nouvelle version",
      age: "15 ans ou plus",
      ageValue: "Confirmé à l'inscription",
      cookiesTitle: "Cookies",
      cookies:
        "Seul le cookie de connexion est utilisé, il est indispensable. Aucune mesure d'audience, aucune pub.",
      delete: "Supprimer mon compte",
      unavailable: "Tes consentements n'ont pas pu être chargés. Réessaie dans un instant.",
    },
  },
  /** The welcome tour (#1340): five cards right after the profile is created. */
  welcomeTour: {
    label: "Visite de bienvenue",
    stepLabel: (step: number, total: number) => `Carte ${step} sur ${total}`,
    seen: "vue",
    skip: "Passer",
    skipLabel: "Passer la visite",
    skipping: "En cours…",
    navLabel: "Cartes de la visite",
    previous: "Carte précédente",
    next: "Suivant",
    swipeHint: "Balaye ou utilise les flèches pour changer de carte.",
    firstPrediction: "Faire mon premier prono",
    joinLeague: "Rejoindre une ligue",
    leaving: "En cours…",
    replayLater: "Tu pourras revoir la visite dans Réglages, Appli.",
    principle: {
      title: "Devine le podium de chaque finale",
      text: "Avant le départ, tu places 3 athlètes sur le podium. Après la course, tu marques des points. Pas besoin d'être un expert : ton intuition compte autant que tes stats.",
    },
    predict: {
      title: "Ton prono en 3 touches",
      text: "Le bon athlète à la bonne place rapporte le plus. Sur le podium mais pas à la bonne marche ? Tu marques quand même.",
      time: "20:45",
      event: "100 m, finale hommes",
      lock: "Fermé dans 2 h",
      lane: (lane: number) => `Athlète du couloir ${lane}`,
    },
    leagues: {
      title: "Joue entre potes",
      text: "Crée ta ligue, envoie le code à tes amis, ton club ou ta famille, et chambrez-vous à chaque finale.",
      codeLabel: "Code d'invitation",
      code: "7A2F9C",
      publicTitle: "Pas d'amis sous la main ?",
      publicText: "Découvre les ligues publiques et rejoins-en une.",
    },
    jokers: {
      title: "Tes jokers retournent une soirée",
      text: "Dans chaque ligue, tu reçois quelques cartes à jouer au bon moment.",
      more: "Et d'autres cartes à découvrir dans tes ligues.",
    },
    climb: {
      title: "Grimpe, collectionne, recrute",
      rows: [
        { title: "Classement", text: "Général, ce soir, par club." },
        { title: "Trophées et badges", text: "Gagne-les au fil des finales." },
        {
          title: "French Track Manager",
          text: "Recrute ton équipe d'athlètes et affronte tes amis.",
        },
      ],
      text: "Classement, trophées, et ton équipe au Manager.",
      managerTutorial: "Voir le tuto",
      managerTutorialLabel: "Voir le tuto de French Track Manager",
    },
  },
  clubPicker: {
    legend: "Ton club (facultatif)",
    searchLabel: "Cherche ton club",
    searchHint:
      "Tape quelques lettres du nom ou de la ville. Ton club est visible par les autres joueurs.",
    results: "Clubs trouvés",
    none: "Aucun club trouvé.",
    change: "Changer",
    missing: "Mon club n'est pas dans la liste",
    newNameLabel: "Nom de ton club",
    newNameHint: "Il sera vérifié par l'équipe avant d'apparaître dans la liste.",
    newCityLabel: "Ville du club",
    backToSearch: "Chercher dans la liste",
  },
  /** The card of a final to predict (#1447), shared with « Mes pronos » (#1445). */
  predictCard: {
    closesIn: (duration: string) => `ferme dans ${duration}`,
    closesInLabel: (duration: string) => `Les pronos ferment dans ${duration}`,
    final: (competition: string, time: string) => `${competition}, finale ${time}`,
    slotsLabel: "Ton podium, encore vide",
    slot: (place: number) => `${ordinal(place)} place`,
    makePodium: "Faire mon podium",
    podiumLabel: "Ton podium",
    other: "Autre athlète",
    countsHere: "Compte ici + au général",
    otherLeagues: (n: number, joker: string | null) =>
      `${n > 0 ? `+ ${n} ${n === 1 ? "autre ligue" : "autres ligues"}` : "Cette ligue seulement"}, ${joker ? `joker ${joker}` : "sans joker"}`,
    modify: "Modifier les ligues et les jokers",
  },
  countdown: {
    locksIn: (duration: string) => `Verrouillage dans ${duration}`,
    locked: "Verrouillé",
    locksInLabel: "Verrouillage dans",
    day: "j",
    /** "2 j 4 h", "3 h 5 min", "42 min", "4 min 12 s", "38 s". */
    duration: (parts: { days: number; hours: number; minutes: number; seconds: number }) => {
      const { days, hours, minutes, seconds } = parts;
      if (days > 0) return hours > 0 ? `${days} j ${hours} h` : `${days} j`;
      if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
      if (minutes >= 10) return `${minutes} min`;
      if (minutes > 0) return seconds > 0 ? `${minutes} min ${seconds} s` : `${minutes} min`;
      return `${seconds} s`;
    },
  },
  picker: {
    profileLabel: (name: string) => `Fiche de ${name}`,
    podium: "Mon podium",
    athletes: "Liste de départ",
    emptyStep: "Touche un athlète",
    choose: "Choisir",
    seasonBest: (mark: string) => `SB ${mark}`,
    personalBest: (mark: string) => `PB ${mark}`,
    /** The tags before a mark in the start list, the mark set apart: « SB 3:56.60 ». */
    seasonBestTag: "SB",
    personalBestTag: "PB",
    odds: (odds: number) => `×${odds.toFixed(2).replace(".", ",")}`,
    oddsLabel: (odds: number) => `cote ${odds.toFixed(2).replace(".", ",")}`,
    proposed: "Athlètes proposés",
    other: "Autre athlète",
    otherHint: "N'importe quel athlète hors de cette liste",
    marksTitle: "Tes perfs",
    marksHint: (tolerance: string) =>
      `Une perf est juste à ${tolerance} près de la marque officielle. Elle ne compte que si l'athlète finit sur le podium. Laisse vide pour ne pas parier.`,
    markLabel: (name: string) => `Perf de ${name}`,
    /** Shown under a mark field: how to write it (#935). */
    markFormat: {
      seconds: "Format ss.cc, facultatif",
      minutes: "Format m:ss.cc, facultatif",
      hours: "Format h:mm:ss, facultatif",
      metres: "Format m.cc, facultatif",
      points: "En points, facultatif",
    },
    /** « Entre 11,00 m et 19,00 m pour le triple saut. » */
    markOutOfRange: (min: string, max: string, discipline: string) => {
      const name = discipline.charAt(0).toLowerCase() + discipline.slice(1);
      return `Entre ${min} et ${max} pour ${/^[aeiouyhéè]/i.test(name) ? "l'" : "le "}${name}.`;
    },
    /** A bound of a range: « 20,00 m », « 9,00 s », « 15:00 », « 6:00:00 », « 10000 pts ». */
    rangeMark: (value: number, unit: "time" | "distance" | "points") => {
      if (unit === "points") return keepUnits(`${Math.round(value)} pts`);
      if (unit === "distance") return keepUnits(`${value.toFixed(2).replace(".", ",")} m`);
      if (value < 60) return keepUnits(`${value.toFixed(2).replace(".", ",")} s`);
      const hours = Math.floor(value / 3600);
      const minutes = Math.floor(value / 60) % 60;
      // The hundredths only when a bound has some (#2379): « 1:02,50 ».
      const hundredths = Math.round((value % 60) * 100);
      const whole = String(Math.floor(hundredths / 100)).padStart(2, "0");
      const rest = hundredths % 100 > 0 ? `,${String(hundredths % 100).padStart(2, "0")}` : "";
      const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes);
      return `${hours > 0 ? `${hours}:` : ""}${mm}:${whole}${rest}`;
    },
    tolerance: (value: number, unit: "time" | "distance" | "points") =>
      `±${unit === "points" ? Math.round(value) : value.toFixed(2).replace(".", ",")} ${{ time: "s", distance: "m", points: "pts" }[unit]}`,
    oddsHint: "La cote multiplie tes points : plus elle est haute, plus le pari rapporte.",
    stepLabel: (rank: 1 | 2 | 3, name: string | null) =>
      `${["1re", "2e", "3e"][rank - 1]} place : ${name ?? "vide"}`,
    athleteLabel: (name: string, rank: 1 | 2 | 3 | null) =>
      rank ? `${name}, placé ${["1er", "2e", "3e"][rank - 1]}. Toucher pour le retirer` : name,
    hint: "Touche les athlètes dans l'ordre : 1er, 2e, 3e.",
    hintComplete: "Touche un athlète déjà placé pour le retirer, ou une marche pour la changer.",
  },
  /** The page of a final once its result is in (#1453), game direction: no emoji. */
  finalResult: {
    /** « Meeting de Rome, mardi 1er déc., finale terminée ». */
    subtitle: (competition: string, day: string) => `${competition}, ${day}, finale terminée`,
    podiumLabel: "Podium officiel",
    /** Over a step: « Italie 2,33 ». */
    step: (countryCode: string, mark: string | null) =>
      mark ? `${countryCode} ${mark}` : countryCode,
    stepLabel: (place: number, names: string) => `${ordinal(place)} : ${names}`,
    mine: {
      title: "Ton résultat",
      points: gain,
      notComputed: "Les points de cette finale ne sont pas encore calculés.",
      pickLabel: (place: number, name: string) => `Ton ${ordinal(place)} : ${name}`,
      hit: {
        exact: "bien placé",
        misplaced: (place: number | null) => (place ? `finit ${ordinal(place)}` : "sur le podium"),
        missed: "pas sur le podium",
      },
      why: (points: number) => `D'où viennent tes ${pts(points)}`,
      lines: {
        exact: (slot: 1 | 2 | 3) => `${slot === 1 ? "1re" : `${slot}e`} place trouvée`,
        misplaced: (count: number) =>
          count === 1
            ? "1 athlète sur le podium, pas à la bonne place"
            : `${count} athlètes sur le podium, pas à la bonne place`,
        perfect: "Podium parfait",
        flair: "Coup de flair",
        odds: "Bonus : tu as misé sur des outsiders",
        marks: "Performances bien estimées",
        none: "Aucun de tes athlètes sur le podium",
      },
      /** A league joker played on the final: « Joker Double dans Les Démos : +24 pts ». */
      joker: (name: string, league: string) => `Joker ${name} dans ${league}`,
      total: "Total",
      none: "Tu n'avais pas de prono sur cette finale.",
      nextOpen: "Pronostiquer la prochaine finale",
    },
    leagues: {
      title: "Toi dans tes ligues sur cette finale",
      all: "Tous les joueurs",
      best: (pseudo: string, points: number) => `Meilleur prono : ${pseudo}, ${gain(points)}`,
      mineBest: "Tu as le meilleur prono de la ligue",
      mineBestAll: "Tu as le meilleur prono",
      alone: "Tu es le seul prono de la ligue",
      /** The place: « 2e » big, « sur 7 » small. */
      rank: (rank: number) => ordinal(rank),
      of: (count: number) => `sur ${count}`,
      rowLabel: (league: string, rank: number, count: number) =>
        `${league} : ${ordinal(rank)} sur ${count}, voir les pronos`,
    },
    sheet: {
      close: "Fermer",
      loading: "Chargement des pronos…",
      error: "Les pronos de cette ligue ne se chargent pas. Réessaie dans un instant.",
      /** « Portal 1er », its tile. */
      favourite: (name: string) => `${name} 1er`,
      favouriteText: (count: number, total: number, right: boolean) =>
        `favori de la ligue (${count} sur ${total})${right ? ", et il a gagné" : ""}`,
      shared: "Partagés",
      sharedText: "pas de favori pour la 1re place",
      perfect: (count: number, total: number) => `${count} sur ${total}`,
      perfectText: "podium parfait dans la ligue",
      listTitle: "Les pronos de la ligue, du meilleur au moins bon",
      me: "Toi",
      picks: "Son podium",
      points: gain,
      pending: "Points pas encore calculés",
    },
    community: {
      title: "Ce qu'a joué la communauté",
      count: (n: number) =>
        n <= 1 ? `${n} prono sur cette finale` : `${n} pronos sur cette finale`,
      favourite: (place: number, name: string) => `${ordinal(place)}, favori ${name}`,
      percent: (percent: number) => `${percent} %`,
      right: "bonne place",
      perfect: (percent: number) => `${percent} %`,
      perfectText: "ont trouvé le podium parfait",
      alone: "Seul",
      aloneText: (name: string, place: number) => `à avoir mis ${name} ${ordinal(place)}`,
      sameText: (name: string, place: number) => `ont mis ${name} ${ordinal(place)} comme toi`,
      spreadTitle: "Répartition des points",
      spreadLater: (min: number) =>
        `La répartition des points s'affiche à partir de ${min} pronos.`,
      range: (min: number, max: number | null) =>
        max === null ? `${min} et +` : min === max ? pts(min) : `${min} à ${max}`,
      rangeLabel: (range: string, count: number, percent: number, mine: boolean) =>
        `${range} : ${count} ${count <= 1 ? "prono" : "pronos"}, ${percent} %${mine ? ", ta tranche" : ""}`,
      empty: "Personne n'a pronostiqué cette finale.",
    },
    entries: (n: number) => `Engagés (${n})`,
  },
  /** « Il me faut quoi pour gagner ? » (#1839): the duel of the evening, after the last lock. */
  photoFinish: {
    title: "Il me faut quoi pour gagner ?",
    leagueLabel: "Dans quelle ligue ?",
    me: "Toi",
    lane: (pseudo: string, pointsOfEvening: number) => `${pseudo} : ${pts(pointsOfEvening)}`,
    headline: (gap: number, leads: boolean) =>
      gap === 0 ? "À égalité" : leads ? `${points(gap)} d'avance` : `${points(gap)} derrière`,
    decided: "C'est joué",
    decidedAhead: (pseudo: string) =>
      `Tu finis devant ${pseudo}, quoi qu'il arrive sur cette finale.`,
    decidedBehind: (pseudo: string) =>
      `${pseudo} reste devant, quoi qu'il arrive sur cette finale.`,
    frozen: (pseudo: string) =>
      `Vous avez le même podium, ${pseudo} et toi : l'écart ne bougera plus.`,
    unsure: "Le résultat de la finale dira qui l'emporte.",
    /** « Tu passes devant si … » / « Tu restes devant si … », then the conditions. */
    ifLead: (leads: boolean) => (leads ? "Tu restes devant si" : "Tu passes devant si"),
    winsViewer: (athlete: string) => `${athlete} gagne`,
    perfectViewer: "ton podium tombe pile",
    missesTarget: (athlete: string) => `${athlete} rate le podium`,
    notWinsTarget: (athlete: string) => `${athlete} ne gagne pas`,
    podiumsLabel: "Les podiums",
    place: (step: 1 | 2 | 3) => String(step),
    caption: "Points de ce soir dans la ligue, jokers compris.",
    settledAhead: "Tu finis devant",
    settledTied: "À égalité",
    settledBehind: "Tu finis derrière",
    settledText: (gap: number, ahead: boolean, pseudo: string) =>
      gap === 0
        ? `Tu finis la soirée à égalité avec ${pseudo}.`
        : `Tu finis la soirée ${points(gap)} ${ahead ? "devant" : "derrière"} ${pseudo}.`,
    onFinal: "Toi, sur cette finale",
    gain: (n: number) => gain(n),
    seeRanking: "Voir le classement de la ligue",
  },
  reveal: {
    title: "Les pronos",
    filtersLabel: "Voir les pronos de",
    all: "Tous les joueurs",
    /** After the name of a filter (all the players, a league): how many of them predicted. */
    tabCount: (n: number) => ` ${n}`,
    count: (n: number) => (n <= 1 ? `${n} prono` : `${n} pronos`),
    me: "Toi",
    /** The league joker played on a podium (#1090), shown when the reveal shows one league. */
    joker: (name: string) => name,
    flair: "Coup de flair",
    flairLine: "Vu venir quand personne ne regardait.",
    hiddenTitle: "Les pronos des autres se dévoilent au verrouillage.",
    hiddenText: "D'ici là, chacun garde son podium pour soi.",
    emptyAll: "Personne n'a pronostiqué cette épreuve.",
    emptyLeague: "Personne dans cette ligue n'a pronostiqué cette épreuve.",
    emptyText: "Même Duplantis commence à 5 m. Rendez-vous à la prochaine.",
    seeEvents: "Voir les autres épreuves",
    places: { first: "1er", second: "2e", third: "3e" },
  },
  consensus: {
    title: "Ce qu'ont pronostiqué les joueurs",
    loading: "Chargement des pronos…",
    error: "Impossible d'afficher ce qu'ont pronostiqué les joueurs.",
    empty: "Personne n'a encore pronostiqué cette épreuve.",
    place: (place: string) => `Pronos pour la place de ${place}`,
    others: "Autres",
    mine: "Toi",
    found: "arrivé à cette place",
    row: (name: string, percent: number, mine: boolean, found: boolean) =>
      `${name} : ${percent} %${mine ? " (ton choix)" : ""}${found ? " (arrivé à cette place)" : ""}`,
    percent: (percent: number) => `${percent} %`,
    samePodium: "ont exactement ton podium",
    alonePodium: "Unique",
    alonePodiumText: "personne d'autre n'a ton podium",
    boldest: (name: string, place: string) => `ton choix le plus original : ${name} en ${place}`,
    perfect: (percent: number) => `${percent} % ont trouvé le podium parfait`,
    perfectNobody: "Personne n'a trouvé le podium parfait.",
  },
  /** The detail of a revealed and scored prediction, line by line (#1155). */
  breakdown: {
    open: "Détail",
    label: (pseudo: string) => `Détail des points de ${pseudo}`,
    exact: { 1: "Vainqueur trouvé", 2: "2e trouvé", 3: "3e trouvé" },
    misplaced: (count: number) =>
      count === 1 ? "1 athlète mal placé" : `${count} athlètes mal placés`,
    perfect: "Podium parfait",
    flair: "Coup de flair",
    odds: "Cotes",
    marks: "Perf juste",
    none: "Aucun athlète sur le podium",
    subtotal: "Sous-total",
    joker: (name: string) => `Joker ${name}`,
    /** A sabotage on the player, in the league (#1262). */
    sabotaged: "Saboté",
    jokerChip: (name: string) => name,
    total: "Total",
    points: gain,
    signed: (n: number) => (n < 0 ? `−${pts(-n)}` : gain(n)),
    pending: "Points pas encore calculés",
    /** How a predicted athlete did, on its pill (the icon is drawn, not written). */
    outcomeLabel: {
      exact: "bonne place",
      on_podium: "sur le podium, mal placé",
      off: "hors podium",
    },
    legend: "Légende",
    rank: (rank: number) => ordinal(rank),
  },
  /** A final inside a league once its result is in (#1155). */
  leagueResult: {
    kicker: (date: string) => `Résultat dans la ligue, ${date}`,
    official: "Podium officiel",
    listTitle: (predicted: number, members: number) =>
      `Les pronos de la ligue, ${predicted} sur ${members}`,
    noPrediction: "Pas de prono",
    noResult: "Le résultat officiel n'est pas encore publié.",
    allPlayers: "Voir la finale pour tous les joueurs",
    notCounted: "Cette épreuve ne compte pas dans la ligue.",
    /** The card « Dernier résultat » at the top of the league. */
    latest: "Dernier résultat",
    latestWinner: "Vainqueur",
    latestMine: "Toi",
    latestPerfect: "Podiums parfaits",
    latestPlace: (rank: number) => ordinal(rank),
    latestSeeAll: "Voir les pronos de la ligue ›",
    latestNobody: "Personne dans la ligue n'a encore de points sur cette finale.",
  },
  /** The « Tous » view of a revealed event: stats, never the list of podiums (#1155). */
  pointsStats: {
    leaguesHint: "Les pronos un par un se regardent dans tes ligues : choisis une ligue en haut.",
    noLeagueHint: "Les pronos un par un se regardent dans une ligue, entre amis.",
  },
  /**
   * The six reactions « La tribune » (#1728), on a revealed podium and under a moment of a
   * league's feed: a word under the drawing, a fuller name for screen readers. No emoji.
   */
  reactions: {
    group: (pseudo: string) => `Réagir au prono de ${pseudo}`,
    words: {
      clap: "Clap",
      false_start: "Faux départ",
      photo_finish: "Photo-finish",
      record: "Record",
      hurdle_down: "Haie à terre",
      on_the_line: "Sur la ligne",
    },
    names: {
      clap: "Clap rythmé",
      false_start: "Faux départ",
      photo_finish: "Photo-finish",
      record: "Record",
      hurdle_down: "Haie renversée",
      on_the_line: "Pile sur la ligne",
    },
    /** « Clap rythmé, 3 »: the button says whether it is mine (aria-pressed). */
    label: (name: string, count: number) => `${name}, ${count}`,
    received: "tes réactions reçues",
  },
  prediction: {
    save: "Enregistrer mon podium",
    saving: "Enregistrement…",
    saved: "Podium enregistré. Tu peux le modifier jusqu'au verrouillage.",
    /** Over a podium that differs from the one on file (#2964); the second while a step is empty. */
    unsaved: "Changement pas encore enregistré. Touche «\u00a0Enregistrer mon podium\u00a0».",
    /** Over a saved podium an athlete left (#3050). */
    incomplete: "Podium incomplet",
    incompleteUnknown: "Une marche est vide : choisis un athlète.",
    unsavedIncomplete:
      "Changement pas encore enregistré. Complète ton podium, puis touche «\u00a0Enregistrer mon podium\u00a0».",
    /** The save, on the button and in the notice at the top of the screen. */
    savedShort: "✓ Podium enregistré",
    none: "Tu n'avais pas pronostiqué cette épreuve : 0 point.",
    visitorTitle: "Connecte-toi pour pronostiquer",
    visitorText: "Il faut un compte pour enregistrer ton podium.",
    signIn: "Se connecter",
    leagueTitle: "Joue aussi avec tes amis",
    leagueText: (competition: string) =>
      `Ton podium compte au classement général et à celui de ${competition}. Dans une ligue, tu te mesures aussi à tes amis.`,
    leagueCreate: "Créer une ligue privée",
    leagueCreatePublic: "Créer une ligue publique",
    leagueJoin: "Rejoindre une ligue publique",
    leagueAdd: (name: string) => `Ajouter à ma ligue « ${name} »`,
  },
  /** The leagues a prediction counts in (#1068): the sheet after a save, the block of the event. */
  predictionLeagues: {
    sheetTitle: "Ajouter ce prono à mes ligues",
    sheetText: "Ton podium compte déjà au classement général. Coche les ligues où il compte aussi.",
    sheetTextOne: (name: string) =>
      `Ton podium compte déjà au classement général. Le faire compter aussi dans « ${name} » ?`,
    sheetTextOrigin: (name: string) =>
      `Ton prono compte dans « ${name} » et au général. Veux-tu l'ajouter aussi à tes autres ligues ?`,
    general: "Classement général",
    always: "Toujours",
    /** « 8 joueurs, tu es 3e », or no points yet. */
    standing: (members: number, rank: number | null) =>
      `${playersCount(members)}, ${rank === null ? "pas encore de points" : `tu es ${ordinal(rank)}`}`,
    sheetNote: (when: string) => `Modifiable depuis la page de l'épreuve jusqu'au verrou, ${when}.`,
    pickOne: "Coche au moins une ligue",
    add: (n: number) => `Ajouter à ${n} ${n <= 1 ? "ligue" : "ligues"}`,
    addTo: (name: string) => `Ajouter à « ${name} »`,
    adding: "Ajout en cours…",
    later: "Plus tard",
    blockTitle: "Ce prono compte dans",
    /** The open event: one block for the leagues and their jokers (#1121). */
    jokersTitle: "Sors tes jokers",
    jokersText: "Allume une ligue, puis pose une carte. Une carte par épreuve et par ligue.",
    noJoker: "Toujours, sans joker",
    /** « tu es 3e, 8 joueurs », with a medal for the first. */
    rankLine: (members: number, rank: number | null) =>
      `${rank === null ? "pas encore de points" : `tu es ${ordinal(rank)}`}, ${playersCount(members)}`,
    switchLabel: (name: string) => `Compter ce prono dans ${name}`,
    off: "Ligue éteinte : ton prono n'y compte pas, tes jokers restent au vestiaire.",
    offConfirm: (joker: string) =>
      `Ton ${joker} est posé ici. Tu éteins la ligue ? La carte revient dans ta main.`,
    takeBack: "Reprendre la carte",
    keep: "Je garde",
    saving: "Enregistrement en cours…",
    openFoot: (when: string) => `Tu peux changer jusqu'au verrou, ${when}.`,
    counts: "Compte",
    notCounted: "Ne compte pas",
    lockedText: (n: number) =>
      n === 0 ? "Au général seulement." : `Au général et dans ${n} ${n <= 1 ? "ligue" : "ligues"}.`,
    lockedFoot: "Épreuve verrouillée : plus de changement.",
  },
  adminLeagues: {
    title: "Ligues",
    subtitle: "Toutes les ligues ; chaque action est notée dans l'Historique.",
    summary: (total: number, publicCount: number) =>
      `${total} ${total <= 1 ? "ligue" : "ligues"} de pronos, ${publicCount} ${publicCount <= 1 ? "publique" : "publiques"}`,
    listLabel: "Ligues",
    searchLabel: "Chercher une ligue",
    searchPlaceholder: "Nom de la ligue ou son admin",
    filter: {
      all: "Toutes",
      idle: "Admin inactif",
      reported: "Signalées",
    },
    /** Under the title: what « Admin inactif » means (#1326). */
    idleHelp:
      "« Admin inactif » : l'admin de la ligue garde son compte mais ne vient plus depuis 30 jours. Ouvre la ligue pour lui donner un nouvel admin.",
    noLeague: "Aucune ligue avec ce filtre.",
    column: {
      name: "Ligue",
      kind: "Type",
      owner: "Admin",
      members: "Membres",
      status: "À voir",
      created: "Créée le",
    },
    public: "Publique",
    private: "Privée",
    noOwner: "Compte supprimé",
    members: (n: number, capacity: number) => `${n} / ${capacity} membres`,
    /** « Privée, 11 membres », on the card of a phone. */
    card: (isPublic: boolean, n: number) =>
      `${isPublic ? "Publique" : "Privée"}, ${n} ${n <= 1 ? "membre" : "membres"}`,
    idle: "Admin inactif",
    reported: "Signalée",
    official: "Officielle",
    /** The official league has no limit. */
    officialMembers: (n: number) => `${n} ${n <= 1 ? "membre" : "membres"}`,
    removeMany: "Supprimer",
    removeTitle: (count: number, name?: string) =>
      name
        ? `Supprimer la ligue « ${name} » ?`
        : `Supprimer ${count <= 1 ? "cette ligue" : `ces ${count} ligues`} ?`,
    removeBody:
      "Ses membres, son classement et ses signalements partent avec elle. C'est définitif.",
    removeSubmit: "Supprimer",
    removedCount: (n: number) => (n <= 1 ? "Ligue supprimée." : `${n} ligues supprimées.`),
    dismissMany: "Ignorer les signalements",
    dismissedCount: (n: number) =>
      n <= 1 ? "Signalements effacés." : `Signalements effacés sur ${n} ligues.`,
    /** The file of a league (#1326, mock-up boards/1323). */
    file: {
      back: "Ligues",
      kicker: (isPublic: boolean, created: string, closed: boolean) =>
        `Ligue de pronos ${isPublic ? "publique" : "privée"}, créée le ${created}${closed ? ", clôturée" : ""}`,
      stats: {
        members: (n: number) => (n <= 1 ? "membre" : "membres"),
        active: (n: number) => (n <= 1 ? "actif en 30 jours" : "actifs en 30 jours"),
        jokers: (n: number) => (n <= 1 ? "joker" : "jokers"),
      },
      competitions: "Compétitions",
      noCompetition: "Aucune compétition pour l'instant.",
      membersTitle: "Membres, par points",
      more: (n: number) => `Voir ${n} de plus`,
      points: pts,
      rank: ordinal,
      /** Instead of the points of a member out of the ranking (#1316). */
      excluded: "Exclu du classement",
      admin: "admin de la ligue",
      suspended: "suspendu",
      /** « actif hier », « actif il y a 3 j ». */
      active: (since: string) => `actif ${since.toLowerCase()}`,
      inactive: (days: number) => `inactif depuis ${days} j`,
      removeMember: (pseudo: string) => `Retirer ${pseudo}`,
      removeMemberTitle: (pseudo: string) => `Retirer ${pseudo} de la ligue ?`,
      removeMemberBody:
        "Ses points et sa place restent dans la ligue. Retour possible avec le code, ou si la ligue est publique.",
      removeMemberSubmit: "Retirer",
      memberRemoved: "Membre retiré.",
      actions: "Actions",
      pending: "En cours…",
      rename: "Renommer",
      renameLabel: "Nouveau nom",
      renameSubmit: "Enregistrer le nom",
      renamed: "Ligue renommée.",
      close: "Clôturer la saison",
      closeTitle: (name: string) => `Clôturer « ${name} » ?`,
      closeBody:
        "Le classement est figé, plus aucun prono ni joker dans la ligue. Tu peux la rouvrir ensuite.",
      closeSubmit: "Clôturer",
      closed: "Saison clôturée.",
      reopen: "Rouvrir la ligue",
      reopenTitle: (name: string) => `Rouvrir « ${name} » ?`,
      reopenBody:
        "Les membres jouent à nouveau dans la ligue. Les trophées donnés à la clôture sont repris, puis redonnés à la prochaine.",
      reopenSubmit: "Rouvrir",
      reopened: "Ligue rouverte.",
      remove: "Supprimer",
      /** The admin of the league does not come any more: the machine proposes, one tap does it. */
      handover: {
        title: (days: number) => `Admin inactif depuis ${days} ${days <= 1 ? "jour" : "jours"}`,
        body: (pseudo: string, since: string) =>
          `${pseudo} ne vient plus depuis le ${since}. Dans la ligue, personne ne peut clôturer la saison ni changer le code d'invitation.`,
        proposed: "Proposé : le membre le plus actif",
        name: (pseudo: string, activity: string) => `Désigner ${pseudo} (${activity})`,
        naming: "Désignation en cours…",
        predictions: (n: number) => `${n} ${n <= 1 ? "prono" : "pronos"} en 30\u00a0jours`,
        other: "Choisir un autre membre",
        others: "Autres membres actifs",
        note: (pseudo: string) =>
          `Une notification prévient les deux, s'ils les ont activées. ${pseudo} reste membre de la ligue.`,
        none: "Personne à proposer : aucun autre membre n'est venu depuis 30 jours, ou il est suspendu. Tu peux clôturer la saison ou supprimer la ligue ci-dessous.",
        done: (pseudo: string) => `${pseudo} est admin de la ligue.`,
        undone: "Désignation annulée.",
      },
      /** The switch of a public league (#1327): one official league at a time. */
      official: {
        title: "Ligue officielle",
        help: "Épinglée en tête de Découvrir avec un badge, sans limite de membres, ouverte même entamée (les points comptent dès l'arrivée). Une seule à la fois.",
        asPlayer: "Voir comme un joueur dans Découvrir",
        on: (former: string | null) =>
          former
            ? `C'est la ligue officielle. « ${former} » perd ce statut et garde ses membres.`
            : "C'est la ligue officielle.",
        off: "Ce n'est plus la ligue officielle. Ses membres restent.",
        undone: "Changement annulé.",
      },
    },
    /** The two games, in the URL (#1213). */
    tabsLabel: "Jeu",
    tabs: { predictions: "Pronos", manager: "Manager" },
  },
  /** The Manager tab of the back-office « Ligues » (#1213). */
  adminManagerLeagues: {
    summary: (total: number, mercato: number, season: number) =>
      `${total} ${total <= 1 ? "ligue" : "ligues"}, ${mercato} en mercato, ${season} en saison`,
    listLabel: "Ligues Manager",
    searchLabel: "Chercher une ligue Manager",
    searchPlaceholder: "Nom de la ligue ou créateur",
    filter: {
      all: "Toutes",
      waiting: "En attente",
      mercato: "Mercato",
      season: "En saison",
      over: "Terminées",
    },
    column: {
      name: "Ligue",
      owner: "Créateur",
      members: "Participants",
      state: "État",
      created: "Créée le",
    },
    noOwner: "Compte supprimé",
    members: (n: number) => `${n} ${n <= 1 ? "participant" : "participants"}`,
    state: {
      waiting: "Mercato pas ouvert",
      mercato: (round: number, endsAt: string) => `Mercato, tour ${round}, clôture ${endsAt}`,
      season: "Saison en cours",
      over: (date: string) => `Terminée le ${date}`,
    },
    created: (date: string, owner: string) => `Créée par ${owner} le ${date}`,
    competitions: "Compétitions",
    noCompetition: "Aucune compétition.",
    renameLabel: "Nouveau nom",
    rename: "Renommer…",
    renameTitle: (from: string, to: string) => `Renommer « ${from} » en « ${to} » ?`,
    renameBody: "Les participants voient le nouveau nom tout de suite.",
    renameSubmit: "Renommer",
    renamed: "Ligue renommée.",
    membersTitle: "Participants",
    membersLoading: "Chargement des participants…",
    noMember: "Aucun participant.",
    owner: "Créateur",
    team: (n: number) => `${n} ${n <= 1 ? "athlète" : "athlètes"}`,
    budget: (n: number) => `Reste ${credits(n)}`,
    /** Once the mercato is open, a participant gets replaced (#1984). */
    replaceMember: "Remplacer",
    replaceMemberLabel: (pseudo: string) => `Remplacer ${pseudo}`,
    removeMember: (pseudo: string) => `Retirer ${pseudo}`,
    removeMemberTitle: (pseudo: string) => `Retirer ${pseudo} de la ligue ?`,
    removeMemberBody:
      "Ses enchères, ses athlètes, ses compositions et ses jokers partent avec lui. Ses confrontations déjà jouées gardent leur score ; les suivantes se jouent contre une équipe vide, « Joueur parti », qui marque 0.",
    removeMemberSubmit: "Retirer",
    memberRemoved: "Participant retiré.",
    remove: "Supprimer…",
    removeMany: "Supprimer",
    removeTitle: (count: number, name?: string) =>
      name
        ? `Supprimer la ligue « ${name} » ?`
        : `Supprimer ${count <= 1 ? "cette ligue" : `ces ${count} ligues`} ?`,
    removeBody:
      "Participants, équipes, enchères, calendrier, scores et palmarès partent avec elle. C'est définitif.",
    removeSubmit: "Supprimer",
    removedCount: (n: number) => (n <= 1 ? "Ligue supprimée." : `${n} ligues supprimées.`),
  },
  /** The file of a club in the back-office (#1321). */
  adminClubFile: {
    title: "Club",
    back: "Clubs",
    rank: (n: number) => ordinal(n),
    noRank: "Non classé",
    rankLabel: "au classement",
    averageLabel: "pts moyens",
    activeOf: (members: number) => `actifs sur ${members}`,
    lookalike: (name: string, players: number) =>
      `Un club à valider ressemble à celui-ci : « ${name} », ${players} joueur${players > 1 ? "s" : ""}. Son nom n'est montré qu'à ce joueur tant qu'il n'est pas validé.`,
    lookalikeLabel: "Club ressemblant",
    looksLike: (name: string) => `Ce club à valider ressemble à « ${name} ».`,
    openIt: "Ouvrir sa fiche",
    validateApart: "Valider à part",
    mergeHere: "Fusionner ici",
    validatedApart: "Validé comme un club à part.",
    mergedHere: "Fusionné : son joueur passe à ce club et en est prévenu.",
    pending: "…",
    undo: "Annuler",
    undone: "Annulé : le club est revenu comme avant.",
    edit: "Modifier",
    mergeInto: "Fusionner dans…",
    toolsLabel: "Modifier ce club",
    cancel: "Annuler",
    mergesTitle: "Fusions",
    mergeLine: (name: string, date: string, players: number) =>
      `${name} · fusionné le ${date}, ${players} joueur${players > 1 ? "s" : ""} repris${players > 1 ? "s" : ""}`,
    noMerges: "Aucun club n'a été fusionné dans celui-ci.",
    settingKicker: "Réglage commun à tous les clubs",
    settingTitle: "Classement des clubs",
    minLabel: "Joueurs actifs minimum pour être classé",
    less: "Un joueur de moins",
    more: "Un joueur de plus",
    range: (min: number, max: number) => `de ${min} à ${max}`,
    effect: (min: number, ranked: number, total: number, delta: number | null) =>
      `Avec ${min} : ${ranked} ${ranked > 1 ? "clubs classés" : "club classé"} sur ${total}${
        delta === null || delta === 0
          ? ""
          : ` (${delta > 0 ? "+" : "−"}${Math.abs(delta)} par rapport à aujourd'hui)`
      }.`,
    staysRanked: (name: string) => `${name} reste classé.`,
    dropsOut: (name: string) => `${name} n'est pas classé.`,
    save: (n: number) => `Enregistrer ${n} joueurs`,
    savedValue: (n: number) => `Enregistré : ${n} joueurs`,
    settingNote:
      "Le classement est recalculé tout de suite. Le changement est noté dans l'Historique.",
  },
  adminClubs: {
    title: "Clubs",
    subtitle:
      "Les clubs importés chaque mois et ceux saisis par les joueurs. Valide, corrige, ajoute ou supprime ; chaque action est notée dans l'historique.",
    searchLabel: "Nom ou ville",
    pending: "À valider",
    source: { import: "Importé", player: "Saisi par un joueur", admin: "Ajouté par l'admin" },
    players: playersCount,
    nameLabel: "Nom",
    cityLabel: "Ville",
    departmentLabel: "Département",
    newClub: "+ Nouveau club",
    create: "Créer le club",
    save: "Enregistrer",
    validate: "Valider",
    pendingAction: "…",
    done: "C'est fait.",
    summary: (total: number, pending: number) =>
      `${total} ${total <= 1 ? "club" : "clubs"}, ${pending} à valider`,
    listLabel: "Clubs",
    searchPlaceholder: "Nom ou ville",
    filter: { pending: "À valider", validated: "Validés", withPlayers: "Avec joueurs" },
    origin: "Origine",
    originAll: "Origine : toutes",
    originShort: { import: "Import", player: "Joueur", admin: "Admin" },
    department: "Département",
    departmentAll: "Département : tous",
    column: {
      name: "Nom",
      city: "Ville",
      department: "Dép.",
      origin: "Origine",
      players: "Joueurs",
      added: "Ajouté le",
      status: "Statut",
    },
    validated: "Validé",
    likely: (name: string) => `Ressemble à ${name}`,
    openFile: "Ouvrir la fiche du club",
    added: (date: string, source: string) => `Ajouté le ${date}, ${source}`,
    removeMany: "Supprimer",
    removeTitle: (count: number) =>
      count <= 1 ? "Supprimer ce club ?" : `Supprimer ces ${count} clubs ?`,
    removeBody: "Leurs joueurs n'auront plus de club et recevront un message. C'est définitif.",
    removeSubmit: "Supprimer",
    validatedCount: (n: number) => (n <= 1 ? "Club validé." : `${n} clubs validés.`),
    removedCount: (n: number) => (n <= 1 ? "Club supprimé." : `${n} clubs supprimés.`),
    saved: "Club enregistré.",
    duplicate: "Doublon probable",
    mergeInto: (name: string) => `Fusionner dans ${name}`,
    mergeHint: "Ses joueurs passent sur ce club et reçoivent un message.",
    mergeOther: "Fusionner dans un autre club",
    mergeSearch: "Club où fusionner",
    mergeTitle: (from: string, into: string) => `Fusionner « ${from} » dans « ${into} » ?`,
    mergeBody:
      "Le club en double disparaît ; ses joueurs passent sur l'autre et reçoivent un message.",
    mergeSubmit: "Fusionner",
    merged: (name: string, players: number) =>
      `Fusionné dans ${name} : ${players} ${players <= 1 ? "joueur déplacé" : "joueurs déplacés"}.`,
    validateAsIs: "Valider tel quel",
    removeOne: "Supprimer",
  },
  demoLogin: {
    title: "Joueurs démo",
    intro:
      "Préproduction seulement : connecte-toi en tant qu'un joueur démo pour voir l'application avec ses ligues, son équipe Manager et ses pronos.",
    listLabel: "Joueurs démo",
    empty: "Aucun joueur démo pour le moment : charge le jeu de démo de la préproduction.",
    signInAs: "Se connecter en tant que",
    signInAsLabel: (pseudo: string) => `Se connecter en tant que ${pseudo}`,
    signingIn: "Connexion en cours…",
    bannerLabel: "Session de démo",
    banner: (pseudo: string) => `Tu joues en tant que ${pseudo}`,
    backToMe: "Revenir à mon compte",
    goingBack: "Retour en cours…",
  },
  /** The queue of the reports (#1925, mock-up boards/1323, « Signalements »). */
  adminReports: {
    title: "Signalements",
    back: "Joueurs",
    /** From the file of a player: only what waits on them. */
    backToFile: "Fiche du joueur",
    /** « 0 sur 3 ». */
    progress: (done: number, total: number) => `${done} sur ${total}`,
    progressLabel: "Signalements traités",
    kind: {
      league: (by: number) => `Nom de ligue signalé par ${playersCount(by)}`,
      emoji: (by: number) => `Réaction signalée par ${playersCount(by)}`,
      message: (by: number) => `Message signalé par ${playersCount(by)}`,
      pseudo: (by: number) => `Pseudo signalé par ${playersCount(by)}`,
    } satisfies Record<ReportKind, (by: number) => string>,
    /** `at`: « hier à 22:14 ». */
    inLeagues: (at: string) => `Liste des ligues publiques, ${at}`,
    inFeed: (league: string, moment: string, at: string) =>
      `Fil de la ligue « ${league} », sous « ${moment} », ${at}`,
    forReason: (reason: string, at: string) => `${reason}, ${at}`,
    file: "Sa fiche",
    fileOf: (pseudo: string) => `Sa fiche : ${pseudo}`,
    history: {
      admin: "Admin : jamais sanctionné.",
      clean: (joined: string) => `Jamais sanctionné. Inscrit le ${joined}.`,
      /** « 1 avertissement, 1 suspension, dernière sanction le 3 déc. 2026. » */
      sanctioned: (warnings: number, suspensions: number, last: string) =>
        [
          warnings > 0 && `${warnings} ${warnings === 1 ? "avertissement" : "avertissements"}`,
          suspensions > 0 && `${suspensions} ${suspensions === 1 ? "suspension" : "suspensions"}`,
          `dernière sanction le ${last}.`,
        ]
          .filter(Boolean)
          .join(", "),
      suspended: "Suspendu en ce moment.",
      provisional: "Pseudo donné par l'équipe.",
    },
    proposed: "Proposé, d'après son historique",
    /** A pseudo is replaced or left, whatever the history. */
    proposedPseudo: "Proposé",
    decide: {
      league: {
        warn: "Renommer et avertir",
        suspend: "Renommer et suspendre 7 jours",
        content: "Renommer la ligue",
      },
      emoji: {
        warn: "Masquer et avertir",
        suspend: "Masquer et suspendre 7 jours",
        content: "Masquer la réaction",
      },
      message: {
        warn: "Masquer et avertir",
        suspend: "Masquer et suspendre 7 jours",
        content: "Masquer le message",
      },
      pseudo: { warn: "Renommer et avertir", suspend: "", content: "" },
    } satisfies Record<ReportKind, Record<Exclude<ReportDecision, "dismiss">, string>>,
    dismiss: "Rien à reprocher",
    pending: "En cours…",
    /** The ready reason of a sanction: the player reads it, the Historique keeps it. */
    reason: {
      league: "Nom de ligue déplacé",
      emoji: "Réaction déplacée dans un fil",
      message: "Message déplacé dans un fil",
    },
    pseudoReason: {
      offensive: "Pseudo insultant ou choquant",
      impersonation: "Pseudo qui se fait passer pour quelqu'un",
      advertising: "Pseudo publicitaire",
    } satisfies Record<PseudoReportReason, string>,
    recorded: (reason: string) =>
      `Motif enregistré : « ${reason} ». Le joueur le voit avec la sanction.`,
    /** What was done, with « Annuler ». */
    done: (
      kind: ReportKind,
      decision: ReportDecision,
      pseudo: string,
      renamed: string | null,
    ): string => {
      if (decision === "dismiss") return "Signalement classé.";
      const change =
        kind === "league"
          ? `Ligue renommée en «\u00a0${renamed}\u00a0»`
          : kind === "pseudo"
            ? `Pseudo changé en ${renamed}`
            : kind === "emoji"
              ? "Réaction masquée"
              : "Message masqué";
      if (decision === "content") return `${change}.`;
      return `${change}, ${pseudo} ${decision === "warn" ? "averti" : "suspendu 7 jours"}.`;
    },
    undone: "Action annulée : le signalement attend de nouveau.",
    emptyTitle: "Plus rien à traiter",
    empty: "Le prochain signalement s'affichera dans le menu et sur le tableau de bord.",
    toPlayers: "Voir les joueurs",
    toFile: "Retour à sa fiche",
  },
  adminPlayers: {
    title: "Joueurs",
    subtitle:
      "Ouvre la fiche d'un joueur pour l'aider ou le modérer. Chaque action est notée dans l'Historique.",
    summary: (total: number, active: number) =>
      `${total} ${total <= 1 ? "inscrit" : "inscrits"}, ${active} ${active <= 1 ? "actif" : "actifs"} cette semaine`,
    toHandle: "Signalements à traiter",
    toHandleHelp: "Ligues, réactions et pseudos signalés par les joueurs.",
    listLabel: "Joueurs",
    searchLabel: "Chercher un joueur",
    searchPlaceholder: "Pseudo, ou e-mail complet",
    /** Under the field as soon as an « @ » is typed (#1323). */
    emailNote:
      "Recherche par e-mail exact : seule une adresse complète trouve un compte. L'adresse ne s'affiche jamais, et la recherche est notée dans l'Historique.",
    search: "Chercher cet e-mail",
    searching: "Recherche en cours…",
    filter: {
      all: "Tous",
      reported: "Signalés",
      blocked: "Suspendus",
      fresh: "Nouveaux (7 jours)",
      idle: "Inactifs 30 j",
      no_prediction: "Sans prono",
    } satisfies Record<PlayerFilter, string>,
    filters: "Filtres",
    filtersActive: (filter: string) => `Filtres : ${filter}`,
    /** What the list shows, above it. */
    shown: (filter: string, query: string) =>
      query ? `${filter}, pseudo avec « ${query} »` : `${filter}, du plus récent au plus ancien`,
    foundByEmail: "Compte trouvé par e-mail exact",
    noEmail:
      "Aucun compte avec cette adresse exacte. Une adresse incomplète ne trouve rien, exprès.",
    noPseudo: (query: string) => `Aucun pseudo ne contient « ${query} » avec ce filtre.`,
    noPlayer: "Aucun joueur avec ce filtre.",
    range: (shown: number, total: number) => `${shown} sur ${total}`,
    more: (n: number) => `Voir ${n} de plus`,
    loadingMore: "Chargement en cours…",
    column: {
      player: "Joueur",
      club: "Club",
      points: "Points",
      predictions: "Pronos",
      leagues: "Ligues",
      activity: "Dernière activité",
      joined: "Inscription",
    },
    points: pts,
    predictions: (n: number) => `${n} ${n <= 1 ? "prono" : "pronos"}`,
    suspended: "Suspendu",
    reported: "Signalé",
    admin: "Admin",
    noClub: "Sans club",
    since: (date: string) => `Inscrit le ${date}`,
    /** A stolen account (#2381). The access token already issued lives an hour at most. */
    stolenTitle: "Compte volé ?",
    stolenHelp:
      "Déconnecte-le de tous ses appareils et coupe ses notifications. Il se reconnecte avec un nouveau lien envoyé à son adresse.",
    signOutConfirmTitle: (pseudo: string) => `Déconnecter ${pseudo} partout ?`,
    signOutConfirmBody:
      "L'appli se ferme tout de suite sur tous ses appareils. Un pirate qui a copié sa connexion peut encore lire et jouer à sa place hors de l'appli pendant une heure au plus, sans pouvoir changer l'adresse ni supprimer le compte. Ça ne s'annule pas.",
    signOutSubmit: "Déconnecter partout",
    signedOut: "Joueur déconnecté de tous ses appareils.",
    /** On the list, once the account of the file is deleted. */
    deleted: "Compte supprimé. Le motif est dans l'Historique.",
    today: "Aujourd'hui",
    yesterday: "Hier",
    daysAgo: (n: number) => `Il y a ${n} j`,
    /** The file of a player (#1324, mock-up boards/1323). */
    file: {
      back: "Joueurs",
      /** From « Exclure d'un classement », opened from the file. */
      backTo: "Fiche du joueur",
      /** « Inscrit le 2 nov. 2026, AC Rivemont, actif hier ». */
      kicker: (joined: string, club: string | null, active: string) =>
        `Inscrit le ${joined}, ${club ?? "sans club"}, actif ${active.toLowerCase()}`,
      points: ptsUnit,
      rank: ordinal,
      noRank: "Pas classé",
      rankLabel: "général",
      predictions: (n: number) => (n <= 1 ? "prono" : "pronos"),
      suspendedUntil: (day: string) => `Suspendu jusqu'au ${day}`,
      suspendedForGood: "Suspendu sans date de fin",
      tabs: "Parties de la fiche",
      tab: { activite: "Activité", support: "Support", moderation: "Modération" },
      reportsBadge: (n: number) => `${n} ${n <= 1 ? "signalement" : "signalements"}`,
      more: (n: number) => `Voir ${n} de plus`,
      leagues: "Ses ligues",
      noLeague: "Dans aucune ligue de pronos.",
      place: (rank: number, size: number) => `${ordinal(rank)} sur ${size}`,
      owner: "admin de la ligue",
      manager: "Ses équipes Manager",
      noManager: "Dans aucune ligue Manager.",
      players: playersCount,
      athletes: athletesCount,
      latest: "Derniers pronos",
      noPrediction: "Aucun prono pour le moment.",
      gain: (n: number) => (n > 0 ? `+${n}` : `${n}`),
      waiting: "en attente",
      trophies: "Ses trophées",
      noTrophy: "Aucun trophée pour le moment.",
      season: (season: string) => `Saison ${season}`,
      support: {
        lastSignIn: "Dernière connexion",
        never: "jamais connecté",
        /** « hier à 21:40 ». */
        at: (day: string, time: string) => `${day} à ${time}`,
        signIn: "Connexion",
        byEmail: (confirmed: boolean) =>
          `code par e-mail, adresse ${confirmed ? "confirmée" : "pas encore confirmée"}`,
        notifications: "Notifications",
        notificationsOff: "activées sur aucun appareil",
        on: (families: string[]) => `activées (${families.join(", ")})`,
        off: (families: string[]) => `coupées (${families.join(", ")})`,
        account: "Compte",
        real: "réel",
        demo: "de démonstration",
      },
      moderation: {
        title: "Signalements et sanctions",
        none: "Aucun signalement en attente, aucune sanction.",
        handle: "Traiter les signalements",
        /** « Ligue « Team » signalée par 2 joueurs ». */
        league: (name: string, by: number) => `Ligue « ${name} » signalée par ${playersCount(by)}`,
        reaction: (what: string, by: number) => `${what} signalé par ${playersCount(by)}`,
        pseudo: (by: number) => `Pseudo signalé par ${playersCount(by)}`,
        pseudoReason: (reason: PseudoReportReason, day: string) =>
          `${messages.playerCard.report.reasons[reason]}, ${day}`,
        inLeague: (league: string, day: string) => `Fil de ${league}, ${day}`,
        warning: "Averti",
        suspension: (days: number | null) =>
          days === null ? "Suspendu sans date de fin" : `Suspendu ${days} jours`,
        state: { running: "en cours", lifted: "levée", over: "terminée" },
        detail: (day: string, state: string | null, reason: string) =>
          `${day}${state ? `, ${state}` : ""}, motif : ${reason}`,
        actions: "Actions",
        rename: "Renommer et avertir",
        suspend: "Suspendre",
        lift: "Lever la suspension",
        exclude: "Exclure d'un classement",
        remove: "Supprimer le compte",
        pending: "En cours…",
        /** The banner in place of a confirmation, with « Annuler ». */
        suspended: {
          "7_days": "Suspendu 7 jours.",
          "30_days": "Suspendu 30 jours.",
          for_good: "Suspendu sans date de fin.",
        } satisfies Record<SuspensionLength, string>,
        lifted: "Suspension levée.",
        undo: "Annuler",
        undone: "Action annulée.",
        renamed: "Pseudo changé, joueur averti.",
        adminNote: "Un admin ne se suspend, ne se renomme, ne se déconnecte ni ne se supprime.",
      },
    },
    /** The sheet of a suspension, of a pseudo replaced or of a deletion: its reason in one tap or typed (#1324). */
    sanction: {
      suspendTitle: (pseudo: string) => `Suspendre ${pseudo}`,
      renameTitle: (pseudo: string) => `Renommer ${pseudo}`,
      renameBody:
        "Son pseudo devient « Joueur_ » suivi de chiffres, partout. Il en choisit ensuite un autre, jamais le même.",
      removeTitle: (pseudo: string) => `Supprimer le compte de ${pseudo}`,
      removeBody:
        "Pronos, points et ligues créées partent avec le compte. C'est définitif, sans « Annuler ».",
      length: "Durée",
      lengths: {
        "7_days": "7 jours",
        "30_days": "30 jours",
        for_good: "Définitif",
      } satisfies Record<SuspensionLength, string>,
      reasons: "Motifs tout prêts",
      readyReasons: [
        "Propos insultants",
        "Triche ou multi-compte",
        "Pseudo inapproprié",
        "Spam",
      ] as const,
      reason: "Motif",
      suspendHint: "Le joueur le voit, l'Historique le garde. Pas de donnée personnelle.",
      removeHint: "L'Historique le garde. Pas de donnée personnelle.",
      previewTitle: "Ce qu'il verra en se connectant",
      preview: (until: string | null, reason: string) =>
        until
          ? `Ton compte est suspendu jusqu'au ${until}. Motif : ${reason}. Tu ne peux plus jouer ni rejoindre de ligue ; tes points et ta place restent.`
          : `Ton compte est suspendu sans date de fin. Motif : ${reason}. Tu ne peux plus jouer et tu sors des classements en cours ; tes points restent dans les saisons terminées.`,
      renamePreview: (reason: string) =>
        `L'équipe te donne un avertissement. Motif : ${reason}. En attendant de choisir un autre pseudo, tu t'appelles Joueur_ suivi de chiffres.`,
      noReason: "Choisis ou écris un motif.",
      cancel: "Annuler",
      suspend: {
        "7_days": "Suspendre 7\u00a0jours",
        "30_days": "Suspendre 30\u00a0jours",
        for_good: "Suspendre",
      } satisfies Record<SuspensionLength, string>,
      rename: "Renommer et avertir",
      remove: "Supprimer",
      pending: "En cours…",
    },
  },
  errors: {
    OFFLINE: "Pas de réseau : rien n'est enregistré. Réessaie une fois connecté.",
    CONNECTION_LOST: "Réseau coupé : on ne sait pas si c'est enregistré. Vérifie ou réessaie.",
    EVENTS_UNAVAILABLE: "Impossible de charger les épreuves pour le moment.",
    EVENT_NOT_FOUND: "Cette épreuve n'existe pas.",
    PROGRAM_ALERT_UNAVAILABLE: "L'alerte n'a pas pu être enregistrée. Réessaie.",
    TROPHY_WITNESS_UNKNOWN: "Aucun joueur ne porte ce pseudo.",
    FUN_FACT_TEXT_INVALID:
      "Le titre (60 caractères au plus) et le texte (280 au plus) sont obligatoires.",
    FUN_FACT_TAG_INVALID: "Choisis une étiquette.",
    FUN_FACT_DATES_INVALID: "La date de fin doit suivre la date de début.",
    FUN_FACT_TIE_INVALID: "Cette compétition ou cette discipline n'existe pas.",
    FUN_FACTS_UNAVAILABLE: "Les faits n'ont pas pu être chargés. Réessaie.",
    PENTATHLON_INCOMPLETE: "Le pentathlon compte toujours cinq questions.",
    PENTATHLON_TEXT_INVALID:
      "Chaque question a un texte (200 caractères au plus) et un type de réponse ; la précision tient en 300 caractères.",
    PENTATHLON_CHOICES_INVALID:
      "Une question à choix propose 2 à 8 choix, tous différents, de 60 caractères au plus.",
    PENTATHLON_POINTS_INVALID:
      "Les points vont de 1 à 10 000 ; les points perdus par écart, de 0 aux points de la question.",
    PENTATHLON_OPENING_INVALID:
      "L'ouverture doit précéder le départ de la première épreuve, qui doit être au programme et pas encore commencée.",
    PENTATHLON_PUBLISHED: "Ce pentathlon est publié : plus rien ne bouge.",
    PENTATHLON_NOT_FOUND: "Enregistre d'abord les cinq questions.",
    PENTATHLON_UNAVAILABLE: "Le pentathlon n'a pas pu être enregistré. Réessaie.",
    PENTATHLON_NOT_OPEN: "Ce pentathlon n'est pas ouvert.",
    PENTATHLON_LOCKED: "Trop tard : la première épreuve est partie, plus rien ne change.",
    PENTATHLON_ANSWER_INVALID: "Cette réponse ne va pas avec la question. Choisis-en une autre.",
    PENTATHLON_ANSWER_UNSAVED: "Ta réponse n'a pas pu être enregistrée. Réessaie.",
    PENTATHLON_UNREADABLE: "Le pentathlon n'a pas pu être chargé. Réessaie.",
    PENTATHLON_STILL_OPEN:
      "Les joueurs peuvent encore répondre : attends le départ de la première épreuve.",
    PENTATHLON_RIGHT_ANSWER_INVALID: "Cette réponse ne va pas avec la question. Vérifie-la.",
    PENTATHLON_ANSWERS_MISSING: "Valide d'abord les cinq réponses.",
    PENTATHLON_ANSWERS_UNAVAILABLE:
      "Les réponses n'ont pas pu être chargées ou enregistrées. Réessaie.",
    NATIONAL_TEAM_DATES_INVALID:
      "Indique l'ouverture et le verrou. Le verrou vient après l'ouverture, avant le début du championnat, et il est encore à venir.",
    NATIONAL_TEAM_SIZE_INVALID: "Le nombre d'athlètes à choisir va de 1 à 50.",
    NATIONAL_TEAM_GENDER_IMPOSSIBLE:
      "Ce minimum par sexe est impossible à tenir : il va de 0 à la moitié des athlètes à choisir.",
    NATIONAL_TEAM_POINTS_INVALID:
      "Les points et le bonus vont de 0 à 1 000, jamais négatifs, avec une valeur pour chaque place.",
    NATIONAL_TEAM_RARE_INVALID:
      "Le choix rare va de 1 à 100 %, et le bonus demande de 1 à 100 000 joueurs.",
    NATIONAL_TEAM_TOO_FEW_FRENCH:
      "L'app compte moins d'athlètes français que d'athlètes à choisir. Complète la liste, puis publie.",
    NATIONAL_TEAM_GENDER_SHORT:
      "L'app ne compte pas assez de Françaises ou de Français pour le minimum par sexe. Complète la liste, puis publie.",
    NATIONAL_TEAM_PUBLISHED: "Ma sélection est publiée : plus rien ne bouge.",
    NATIONAL_TEAM_NOT_FOUND: "Enregistre d'abord les réglages.",
    NATIONAL_TEAM_UNAVAILABLE:
      "Les réglages de Ma sélection n'ont pas pu être chargés ou enregistrés. Réessaie.",
    NOT_LEAGUE_MEMBER: "Seuls les membres de la ligue peuvent voir ça.",
    NATIONAL_TEAM_UNREADABLE: "Ta sélection n'a pas pu être chargée. Réessaie.",
    CHAMPIONSHIP_HOME_UNREADABLE: "Les jeux du championnat n'ont pas pu être chargés. Réessaie.",
    NATIONAL_TEAM_NOT_OPEN: "Ce jeu n'est pas ouvert.",
    NATIONAL_TEAM_LOCKED: "Trop tard : les sélections sont fermées, plus rien ne change.",
    NATIONAL_TEAM_ATHLETE_INVALID: "Cet athlète ne peut plus être choisi. Prends-en un autre.",
    NATIONAL_TEAM_COMPLETE: "Ta sélection est déjà complète. Retire un athlète pour changer.",
    NATIONAL_TEAM_GENDER_FULL:
      "Les places qui restent sont pour l'autre sexe. Retire un athlète pour changer.",
    NATIONAL_TEAM_PICK_UNSAVED: "Ton choix n'a pas pu être enregistré. Réessaie.",
    NATIONAL_SELECTION_TOO_EARLY:
      "Les joueurs peuvent encore choisir : attends le verrou pour publier la vraie sélection.",
    NATIONAL_SELECTION_DATES_INVALID:
      "Vérifie les dates : l'annonce vient après le verrou, au plus tard aujourd'hui, et la prochaine vient ensuite.",
    NATIONAL_SELECTION_SIZE_INVALID: "Il faut de 1 à 200 athlètes reconnus pour publier.",
    NATIONAL_SELECTION_TO_CHECK: "Il reste un nom à vérifier. Regarde la liste, puis publie.",
    NATIONAL_SELECTION_ATHLETE_INVALID:
      "Un de ces noms ne peut pas être créé. Corrige-le dans la liste, et choisis femme ou homme.",
    NATIONAL_SELECTION_ATHLETE_EXISTS:
      "Un athlète de l'app porte déjà un de ces noms, peut-être sous un autre pays. Corrige sa fiche, puis reviens.",
    NATIONAL_SELECTION_UNAVAILABLE:
      "La vraie sélection n'a pas pu être chargée ou enregistrée. Réessaie.",
    TROPHIES_UNAVAILABLE: "Les trophées n'ont pas pu être chargés. Réessaie.",
    RANKING_EXCLUSION_INVALID: "Ce joueur ou ce classement est introuvable.",
    RANKING_ALREADY_EXCLUDED: "Déjà exclu de ce classement.",
    PODIUM_FLAG_ALREADY_DISMISSED: "Ce podium est déjà gardé tel quel.",
    RANKING_EXCLUSION_UNAVAILABLE: "L'exclusion n'a pas pu être enregistrée. Réessaie.",
    SEASON_CUTOVER_INVALID: "Choisis un jour qui existe, entre juillet et décembre.",
    SEASON_UNAVAILABLE: "La date de début de saison n'a pas pu être enregistrée. Réessaie.",
    CLUB_MIN_PLAYERS_INVALID: "Choisis un nombre de joueurs entre 2 et 10.",
    CLUB_MIN_PLAYERS_UNAVAILABLE: "Le minimum de joueurs n'a pas pu être enregistré. Réessaie.",
    REMINDER_SETTINGS_INVALID: "Choisis un délai parmi ceux proposés.",
    REMINDER_SETTINGS_UNAVAILABLE:
      "Tes rappels n'ont pas pu être enregistrés. Réessaie dans un instant.",
    ANNOUNCEMENT_INVALID:
      "Annonce incomplète : un titre de 60 caractères au plus, un sous-titre de 120 au plus, et un lien d'écoute pour un épisode.",
    POLL_INVALID:
      "Sondage incomplet : une question, 2 à 4 réponses différentes de 40 caractères au plus, et une clôture à venir.",
    POLL_NOT_FOUND: "Ce sondage n'existe plus.",
    POLL_CLOSED: "Ce sondage est clos : les votes sont fermés.",
    POLL_ALREADY_VOTED: "Tu as déjà voté à ce sondage.",
    COMMUNITY_UNAVAILABLE: "Les annonces et les sondages n'ont pas pu être chargés. Réessaie.",
    PUSH_INVALID:
      "Notification incomplète : un titre de 40 caractères au plus, un message de 120 au plus, sans emoji, et une cible qui existe.",
    PUSH_LIMIT: "Tu as déjà fait ton envoi libre d'aujourd'hui. Reviens demain.",
    PUSH_TOO_LATE: "Trop tard : la notification est déjà partie ou annulée.",
    PUSH_UNAVAILABLE: "Les notifications n'ont pas pu être chargées. Réessaie.",
    PODCAST_FEED_URL_INVALID:
      "L'adresse du flux doit commencer par https:// et ne contenir ni identifiant ni mot de passe.",
    PODCAST_FEED_UNAVAILABLE: "Le flux du podcast n'a pas pu être lu.",
    PODCAST_PROPOSAL_NOT_FOUND: "Cet épisode a déjà été traité.",
    EMAIL_INVALID: "Cette adresse e-mail n'a pas l'air valide.",
    CODE_INVALID: "Code incorrect ou expiré. Vérifie-le ou demande-en un nouveau.",
    AUTH_UNAVAILABLE: "La connexion ne marche pas pour le moment. Réessaie dans un instant.",
    CAPTCHA_FAILED: "La vérification anti-robot n'a pas abouti. Coche-la à nouveau puis réessaie.",
    CAPTCHA_UNAVAILABLE:
      "La vérification anti-robot ne s'affiche pas. Réessaie ; si ça bloque encore, recharge la page.",
    ACCOUNT_SUSPENDED:
      "Ton compte est suspendu : tu ne peux pas faire ça pour le moment. Le motif et la durée sont sur l'accueil.",
    PLAYER_UNKNOWN: "Ce joueur n'existe plus (ou c'est un admin).",
    EMAIL_SEARCH_LIMIT:
      "Tu as fait 10 recherches par e-mail en une minute. Attends un peu, puis réessaie.",
    REPORT_ALREADY_HANDLED:
      "Ce signalement est déjà traité, ou ce qui était signalé n'existe plus.",
    REPORTS_UNAVAILABLE:
      "Impossible de joindre les signalements pour le moment. Réessaie dans un instant.",
    PLAYER_ALREADY_SUSPENDED:
      "Ce joueur est déjà suspendu. Pour changer la durée, lève d'abord la suspension.",
    PLAYER_NOT_SUSPENDED: "La suspension est déjà terminée ou levée.",
    SANCTION_REASON_INVALID: "Donne un motif de 200 caractères au plus.",
    PLAYERS_UNAVAILABLE:
      "Impossible de joindre les données des joueurs pour le moment. Réessaie dans un instant.",
    EMAIL_UNCHANGED: "C'est déjà ton adresse de connexion.",
    EMAIL_TAKEN: "Cette adresse est déjà utilisée par un autre compte.",
    AGE_NOT_CONFIRMED: "Tu dois avoir 15 ans ou plus pour jouer.",
    TERMS_NOT_ACCEPTED:
      "Pour jouer, accepte les conditions d'utilisation et la politique de confidentialité.",
    CONSENTS_UNAVAILABLE: "Ton accord n'a pas pu être enregistré. Réessaie dans un instant.",
    SECOND_FACTOR_CODE_INVALID:
      "Ce code ne marche pas. Tape celui que ton appli affiche maintenant : il change toutes les 30 secondes.",
    SECOND_FACTOR_UNAVAILABLE: "La double vérification ne répond pas. Réessaie dans un instant.",
    ADMIN_TEAM_UNAVAILABLE: "L'équipe admin ne répond pas. Réessaie dans un instant.",
    GAME_PULSE_UNAVAILABLE: "Le pouls du jeu ne répond pas. Réessaie dans un instant.",
    STORY_UNAVAILABLE: "Les chiffres de la soirée ne répondent pas. Réessaie dans un instant.",
    STORY_EVENING_UNKNOWN: "Aucune finale à raconter pour cette soirée.",
    JOB_RUNS_UNAVAILABLE: "La santé de l'app ne répond pas. Réessaie dans un instant.",
    ERROR_COUNT_UNAVAILABLE: "Sentry ne répond pas. Réessaie dans un instant.",
    NOT_OWNER: "Seul le propriétaire ajoute ou retire un admin.",
    ADMIN_CONFIRM_REQUIRED: "Coche la case pour confirmer que tu donnes l'accès au back-office.",
    ADMIN_PLAYER_UNKNOWN: "Aucun joueur n'a ce pseudo : il doit d'abord créer son compte.",
    ADMIN_ALREADY: "Ce joueur est déjà admin.",
    ADMIN_PLAYER_SUSPENDED: "Ce joueur est suspendu : lève d'abord sa suspension sur sa fiche.",
    ADMIN_UNKNOWN: "Cet admin n'est plus dans l'équipe.",
    OWNER_NOT_REMOVABLE: "Le propriétaire ne peut pas être retiré.",
    SUGGESTION_INVALID: "Ton message doit faire entre 10 et 1 000 caractères.",
    SUGGESTION_LIMIT: "Tu as envoyé 5 suggestions aujourd'hui : reviens demain",
    SUGGESTION_UNKNOWN: "Cette suggestion n'existe plus.",
    SUGGESTIONS_UNAVAILABLE: "La boîte à idées ne répond pas. Réessaie dans un instant.",
    PSEUDO_INVALID:
      "Ce pseudo n'est pas valable : 2 à 24 caractères (lettres latines, chiffres, espace, _ - .).",
    PSEUDO_TAKEN: "Ce pseudo est déjà pris, essaie-en un autre.",
    PSEUDO_BANNED:
      "Ce pseudo n'est pas possible (insulte, nom officiel ou lien). Choisis-en un autre.",
    PSEUDO_REPLACED: "L'équipe a remplacé ce pseudo : choisis-en un autre.",
    PSEUDO_ALREADY_REPLACED: "Ce pseudo est déjà celui que l'équipe a donné au joueur.",
    PSEUDO_UNKNOWN: "Ce joueur vient de changer de pseudo. Recharge la page.",
    BIB_NUMBER_INVALID: "Ton numéro de dossard : de 0 à 999, sans zéro devant.",
    BIB_COLOR_INVALID: "Choisis une des six couleurs proposées.",
    OUTFIT_INVALID: "Cette tenue n'existe pas : choisis parmi celles proposées.",
    OUTFIT_COLORS_SAME: "Le motif et le maillot ont la même couleur : change l'une des deux.",
    OUTFIT_LOCKED: "Tu n'as pas encore gagné cet animal ou ce laurier.",
    PROFILE_EXISTS: "Tu as déjà un profil.",
    PROFILE_UNAVAILABLE: "Le profil n'est pas disponible pour le moment. Réessaie dans un instant.",
    BADGES_UNAVAILABLE:
      "Les badges ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    NOT_ADMIN: "Seul un administrateur peut faire ça.",
    DEMO_LOGIN_DISABLED: "Cette page n'existe qu'en préproduction.",
    DEMO_PLAYER_ONLY:
      "Seul un joueur démo (adresse en @example.test, pas un admin) peut être incarné.",
    ATHLETE_NOT_PROPOSED: "Choisis parmi les athlètes proposés ou « Autre athlète ».",
    ATHLETE_NOT_IN_EVENT: "Cet athlète ne participe pas à cette épreuve.",
    RESULT_INVALID:
      "Podium impossible : au moins un athlète classé, sans place sautée (les ex æquo partagent un rang), et une place pour chaque athlète arrivé.",
    RESULT_NOBODY_RANKED:
      "Personne n'est classé sur cette feuille : il faut au moins un athlète classé.",
    RESULTS_UNAVAILABLE:
      "Les résultats ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    LEAGUE_NAME_INVALID:
      "Ce nom n'est pas valable : 2 à 40 caractères (lettres latines, chiffres, emoji, ponctuation simple).",
    LEAGUE_NAME_BANNED:
      "Ce nom n'est pas possible pour une ligue (insulte, nom officiel ou lien). Choisis-en un autre.",
    LEAGUE_FAMILY_INVALID: "Cette famille d'épreuves n'existe pas.",
    LEAGUE_ALL_EVENTS: "Cette ligue compte déjà toutes les épreuves.",
    LEAGUE_JOKERS_INVALID:
      "Une ligue se joue avec 5 jokers différents parmi ceux proposés, ou tous s'il y en a moins. Vérifie ta sélection.",
    LEAGUE_JOKERS_FROZEN:
      "Une épreuve de la ligue est déjà verrouillée : ses jokers ne changent plus.",
    LEAGUE_CODE_UNKNOWN: "Ce code ne correspond à aucune ligue. Vérifie-le auprès de ton ami.",
    ALREADY_MEMBER: "Tu fais déjà partie de cette ligue.",
    LEAGUE_FULL: "Cette ligue est complète.",
    LEAGUE_NOTHING_LEFT:
      "Plus aucune épreuve à pronostiquer dans cette ligue : rejoins-en une autre ou crée la tienne.",
    LEAGUE_TOO_MANY_ATTEMPTS:
      "Trop de codes erronés : réessaie dans une heure, ou demande le lien d'invitation à ton ami.",
    LEAGUE_NOT_FOUND: "Cette ligue n'existe pas ou tu n'en fais pas partie.",
    LEAGUE_OWNER_MUST_HAND_OVER:
      "Tu as créé cette ligue : confie-la d'abord à un autre membre avant de la quitter.",
    LEAGUE_OFFICIAL:
      "C'est la ligue officielle : son créateur ne peut pas la quitter tant qu'elle a ce statut.",
    NOT_LEAGUE_OWNER: "Seul le créateur de la ligue peut faire ça.",
    LEAGUE_IN_PROGRESS:
      "Une épreuve de la ligue est en cours : tu pourras agir une fois les résultats saisis.",
    LEAGUE_MEMBER_UNKNOWN: "Ce joueur ne fait pas partie de la ligue.",
    LEAGUES_UNAVAILABLE:
      "Les ligues ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    CLUBS_UNAVAILABLE:
      "La liste des clubs est indisponible pour le moment. Réessaie dans un instant.",
    NOTIFICATIONS_UNAVAILABLE:
      "Les notifications ne peuvent pas être activées pour le moment. Réessaie dans un instant.",
    SEX_INVALID: "Choisis Femme, Homme ou « Je préfère ne pas le dire ».",
    CLUB_NAME_INVALID: "Le nom du club doit faire entre 2 et 120 caractères, en lettres latines.",
    CLUB_NAME_BANNED: "Ce nom de club n'est pas possible (insulte, nom officiel ou lien).",
    CLUB_UNKNOWN: "Ce club n'existe plus dans la liste. Cherche-le à nouveau.",
    PROFILE_DETAILS_EMPTY: "Choisis ton club ou au moins une discipline.",
    CLUB_MERGE_SAME: "Choisis un autre club que celui à fusionner.",
    CLUB_UNDO_CHANGED: "Trop tard pour annuler : le club a changé depuis. Défais-le à la main.",
    MERCATO_RERUN_FAILED:
      "La clôture du tour a échoué : rien n'a changé dans la ligue. Transmets le code ci-dessous.",
    LEAGUE_ADMIN_ACTIVE: "Rien à faire : l'admin de cette ligue est actif.",
    LEAGUE_HEIR_REFUSED:
      "Ce membre est suspendu ou ne vient plus depuis 30 jours. Choisis-en un autre.",
    LEAGUE_OFFICIAL_REFUSED:
      "Seule une ligue publique et non clôturée peut devenir la ligue officielle.",
    LEAGUE_OWNER_STAYS:
      "Le créateur ne se retire pas : il passe la main, ou supprime la ligue entière.",
    RANKING_UNAVAILABLE:
      "Le classement n'est pas disponible pour le moment. Réessaie dans un instant.",
    RESULT_MISSING: "Saisis d'abord le résultat officiel de cette épreuve.",
    RESULT_INCOMPLETE:
      "Une place du podium officiel a été sautée : corrige la feuille avant de calculer.",
    EVENT_NOT_LOCKED: "Les pronos de cette épreuve ne sont pas encore fermés.",
    POINTS_UNAVAILABLE:
      "Les points ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    PERSONAL_BESTS_UNAVAILABLE:
      "Tes PB ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    INVALID_REACTION: "Cette réaction n’existe pas.",
    REACTION_NOT_ALLOWED: "Tu peux réagir aux pronos des autres une fois l’épreuve verrouillée.",
    MOMENT_REACTION_REFUSED: "Seuls les membres de la ligue réagissent à ses moments.",
    REACTION_UNKNOWN: "Cette réaction n’est plus là.",
    REACTION_UNAVAILABLE: "Ta réaction n’a pas pu être envoyée. Réessaie.",
    REPORT_REASON_INVALID: "Choisis un des trois motifs.",
    REPORT_UNAVAILABLE: "Le signalement n'est pas parti. Réessaie dans un instant.",
    REPORT_LIMIT:
      "Tu as déjà envoyé 20 signalements en 24 heures : l’équipe les examine. Réessaie demain.",
    REVEAL_UNAVAILABLE:
      "Les pronos des autres ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    PODIUM_INVALID: "Choisis trois athlètes différents pour ton podium.",
    PREDICTION_LOCKED:
      "Trop tard : cette épreuve vient d'être verrouillée. Ton podium n'a pas été enregistré.",
    SCORING_RULE_INVALID:
      "Une valeur du barème sort de ses bornes : reviens au barème et règle-la avec − et +.",
    JOKER_CUT_REASON_MISSING: "Choisis un motif pour couper ce joker.",
    JOKER_CUT_TOO_LATE:
      "Trop tard pour annuler : le joker est coupé. Tu peux le remettre dans toutes les ligues.",
    JOKER_ALREADY_OFF: "Ce joker est déjà retiré, ou sa coupure est en cours. Recharge la page.",
    JOKER_VALUE_INVALID: "Cette valeur sort des bornes du joker : règle-la avec − et +.",
    SCORING_RULE_UNKNOWN: "Cette ligne du barème n'existe pas.",
    SCORING_RULES_UNAVAILABLE:
      "Le barème ne peut pas être lu pour l'instant. Réessaie dans un moment.",
    SCALE_REASON_INVALID: "Écris le motif de la correction, en 200 caractères au plus.",
    COMPETITION_NOT_UNDERWAY:
      "Seule une compétition en cours se corrige : avant son premier verrou, change simplement le barème.",
    ODDS_NOT_READY:
      "Les cotes de cette épreuve arrivent bientôt : les pronos s'ouvriront avec elles.",
    ROUND_NOT_READY: "Les pronos ouvrent quand les tours précédents sont terminés.",
    NO_NEXT_ROUND: "Ce tour ne mène à aucun autre : choisis d'abord le tour suivant.",
    ROUND_UNAVAILABLE: "La qualification n'a pas pu être faite. Réessaie.",
    PREDICTION_UNAVAILABLE:
      "Ton prono n'est pas disponible pour le moment. Réessaie dans un instant.",
    JOKER_NOT_AVAILABLE:
      "Ce joker n'est plus dans ta main : chacun ne se joue qu'une fois par ligue.",
    JOKER_SPY_SPENT: "L'Espion est déjà joué sur cette épreuve : il y reste.",
    JOKER_SPY_TOO_EARLY:
      "Pas encore assez de pronos : l'Espion se joue quand 3 autres membres de la ligue ont pronostiqué. Il reste dans ta main.",
    JOKER_NOT_IN_LEAGUE: "Ajoute d'abord ton podium à cette ligue pour y jouer un joker.",
    JOKER_LOCKED: "Trop tard : l'épreuve est verrouillée, le joker ne change plus.",
    JOKER_BAD_TARGET: "Choisis un autre joueur de la ligue à saboter.",
    JOKER_MIRROR_TOP:
      "Le Miroir est fait pour remonter, pas pour creuser l'écart : tu es dans le top 3.",
    JOKER_BAD_MARK: "Donne une marque plausible pour cette épreuve, par exemple 9,85.",
    JOKER_COCORICO_OFF:
      "Pas de Cocorico sur cette épreuve : aucun Français engagé, ou c'est un championnat national.",
    JOKERS_UNAVAILABLE:
      "Les jokers ne sont pas disponibles pour le moment. Réessaie dans un instant.",
    MANAGER_JOKER_NO_DUEL: "Pas de joker sur cette journée : elle n'a pas de confrontation.",
    MANAGER_JOKER_AWAY: "L'Avantage terrain se joue seulement à domicile.",
    MANAGER_JOKER_BAD_TARGET: "Ce choix ne va pas avec ce joker. Choisis un autre athlète.",
    MANAGER_JOKER_NO_COACHING:
      "Le coaching n'est plus possible : il sert une fois, avant le départ de l'épreuve.",
    MANAGER_SCOUT_FINAL: "Le Scout est posé sur cette journée : il y reste, pas d'autre carte.",
    MANAGER_TRANSFER_CLOSED:
      "Pas de Transfert express maintenant : attends la fin du mercato, ou les résultats de la confrontation en cours.",
    MANAGER_TRANSFER_OVER_BUDGET:
      "Ce transfert dépasserait ton budget : choisis un athlète moins cher.",
    MANAGER_TRANSFER_NOT_COMPLIANT:
      "Ton équipe ne serait plus conforme : recrute un athlète de la même famille (et du même sexe si besoin).",
    DELETION_NOT_CONFIRMED: "Coche la case pour confirmer la suppression.",
    START_LIST_INVALID: `Choisis entre 1 et ${MAX_START_LIST} athlètes, chacun une seule fois.`,
    START_LIST_IN_USE:
      "Un athlète classé reste sur la liste de départ. Une fois l'épreuve verrouillée, un athlète pronostiqué aussi.",
    START_LIST_UNAVAILABLE: "La liste de départ n'a pas pu être enregistrée. Réessaie.",
    IMPORT_COUNTRY_MISSING:
      "Chaque nouvel athlète a besoin d'un nom et d'un code pays à trois lettres (FRA, USA…).",
    IMPORT_ATHLETE_INVALID:
      "Un nouvel athlète a un nom invalide : 2 à 120 caractères, en lettres latines, sans « < » ni « > ».",
    IMPORT_ATHLETE_DUPLICATE:
      "Un nouvel athlète est déjà dans le catalogue, ou deux fois dans le collage : choisis l'athlète existant.",
    IMPORT_TOO_MANY_NEW:
      "100 nouveaux athlètes au plus à la fois : enregistre la liste avec les 100 premiers, puis recolle la liste entière.",
    ADMIN_LOG_UNAVAILABLE: "L'historique n'a pas pu être chargé. Réessaie.",
    ATHLETE_NOT_FOUND: "Cet athlète n'existe pas.",
    TOLERANCE_INVALID:
      "Tolérance invalide : de 0,01 à 300 s, 5 m ou 500 points selon l'unité, au centième près.",
    MARK_RANGE_INVALID:
      "Bornes invalides : deux marques au-dessus de zéro, au centième, la basse sous la haute.",
    DISCIPLINE_IN_USE: "Cette discipline est utilisée : elle ne peut pas être supprimée.",
    CHRONO_MARGIN_INVALID:
      "Marge Chrono invalide : de 0,01 à 300 s, 5 m ou 500 points selon l'unité, au centième près.",
    ODDS_INVALID:
      "Propose au moins un athlète de la liste de départ, chacun avec une cote positive, plus la cote « autre athlète ».",
    ODDS_LOCKED: "L'épreuve est verrouillée : les cotes ne changent plus.",
    FRENCHTRACK_UNAVAILABLE: "Le défi FrenchTrack n'a pas pu être chargé. Réessaie.",
    FRENCHTRACK_LOCKED: "L'épreuve est verrouillée : le prono de FrenchTrack ne change plus.",
    FRENCHTRACK_PICK_INVALID: "Choisis trois athlètes différents de la liste de départ.",
    WIKIDATA_UNAVAILABLE: "Wikidata n'a pas répondu. Les fiches gardent leurs dernières valeurs.",
    WIKIDATA_TIMEOUT:
      "Wikidata met trop de temps à répondre. Réessaie dans un moment : les fiches gardent leurs dernières valeurs.",
    WORLD_ATHLETICS_UNAVAILABLE:
      "World Athletics n'a pas répondu ou a refusé la lecture. Les fiches gardent leurs dernières valeurs.",
    WORLD_ATHLETICS_UNREADABLE:
      "Les pages de World Athletics ont changé : rien n'a été écrit. Les fiches gardent leurs dernières valeurs.",
    ODDS_UNAVAILABLE: "Les cotes n'ont pas pu être chargées. Réessaie.",
    COMPETITION_INVALID:
      "Il faut un nom, un type, des dates dans l'ordre, un fuseau horaire valide et un code pays à trois lettres (facultatif).",
    COMPETITION_NOT_FOUND: "Cette compétition n'existe pas.",
    COMPETITION_FINISHED: "Cette compétition est terminée : choisis-en une à venir ou en cours.",
    LEAGUE_COMPETITION_REQUIRED:
      "Choisis au moins une compétition à venir ou en cours pour créer ta ligue.",
    COMPETITIONS_UNAVAILABLE: "Les compétitions n'ont pas pu être chargées. Réessaie.",
    HAS_PREDICTIONS:
      "Des joueurs ont déjà pronostiqué : on ne peut plus supprimer, ni changer le tour d'une épreuve.",
    EVENT_HAS_RESULT:
      "Le résultat de cette épreuve est saisi : ses pronos ne peuvent plus rouvrir. L'horaire se corrige, le verrouillage reste.",
    EVENT_IN_EXPRESS:
      "Cette épreuve fait partie d'une soirée Manager express publiée : elle ne se supprime qu'après le verrouillage de la soirée.",
    EVENT_CANCELLED: "Cette épreuve est annulée : rien ne s'y joue ni ne s'y saisit.",
    CANCELLATION_INVALID: "Choisis un motif. Un autre motif s'écrit en 80 caractères au plus.",
    CANCELLATION_HAS_RESULT: "Le résultat de cette épreuve est saisi : elle ne s'annule plus.",
    CANCELLATION_NOTHING_LEFT:
      "Il ne reste aucune finale à annuler : toutes ont un résultat ou sont déjà annulées.",
    EVENT_LOCKED:
      "L'épreuve est verrouillée : horaire, tour et verrou ne changent qu'avec « Corriger une erreur » et un motif.",
    EVENT_INVALID: "Il faut une discipline, une catégorie, un tour, un horaire et un verrouillage.",
    ATHLETE_ON_START_LIST:
      "Cet athlète est sur une liste de départ de la compétition : retire-le d'abord.",
    ATHLETE_INVALID: "Il faut un nom, un code pays à trois lettres (FRA, USA…) et un genre.",
    MARK_INVALID:
      "Cette marque ne correspond pas à la discipline (ex. 10.62, 1:56.70, 2.04, 8125).",
    MARK_OUT_OF_RANGE: "Cette marque est hors des valeurs possibles pour la discipline.",
    MARK_OUT_OF_RANGE_CONFIRM:
      "Une marque est hors des valeurs habituelles de la discipline. Vérifie-la, puis coche la confirmation pour l'enregistrer quand même.",
    PERFORMANCES_INVALID:
      "Chaque athlète une seule fois, une place à partir de 1, et rien d'autre que le statut pour un DNS, DNF ou DQ.",
    PERFORMANCE_MARK_MISSING: "Un athlète arrivé a besoin d'une place ou d'une marque.",
    PERFORMANCES_UNAVAILABLE: "Impossible de lire ou d'enregistrer les performances. Réessaie.",
    DATE_INVALID: "La date doit être au format AAAA-MM-JJ.",
    DISCIPLINE_NOT_FOUND: "Cette discipline n'existe pas.",
    DISCIPLINE_EXISTS: "Cette discipline existe déjà.",
    DISCIPLINE_NAME_INVALID: "Donne un nom (2 à 40 caractères), une famille et une unité.",
    DISCIPLINES_UNAVAILABLE: "Les disciplines n'ont pas pu être chargées. Réessaie.",
    DISCIPLINE_TEXT_TOO_LONG:
      "Texte trop long : 400 caractères au plus pour « C'est quoi ? », 300 pour le conseil.",
    RECORD_INVALID:
      "Record incomplet : une marque lisible, un détenteur (2 à 80 caractères) et une année (1900 à 2100).",
    ATHLETES_UNAVAILABLE: "La fiche athlète n'a pas pu être chargée. Réessaie.",
    ATHLETE_PRICE_INVALID:
      "Le prix est un nombre entier de crédits, au moins 1 (vide pour retirer l'athlète du catalogue).",
    ATHLETE_PROFILE_INVALID: "Choisis un état dans la liste.",
    EVENING_EMPTY: "Aucun podium trouvé : dépose le PDF du chronométreur ou colle les résultats.",
    EVENING_TOO_LONG: "Texte trop long : 3 000 lignes au plus.",
    EVENING_FILE_TOO_BIG: "Fichier trop gros : 5 Mo et 50 pages au plus.",
    EVENING_FILE_UNREADABLE:
      "Fichier illisible, ou sans texte : essaie un autre PDF ou colle les résultats.",
    EVENING_EVENT_OPEN:
      "Les pronos de cette épreuve sont encore ouverts : enregistrer un résultat les verrouillerait. Vérifie l'heure.",
    EVENING_EVENT_NOT_READY: "Un point reste à régler sur cette épreuve : elle n'est pas envoyée.",
    EVENING_RESULT_KEPT:
      "Cette épreuve a déjà un résultat différent : utilise « Corriger » pour le remplacer.",
    MEETING_EMPTY: "Aucun athlète trouvé : vérifie le fichier ou colle une ligne par athlète.",
    MEETING_TOO_LONG: "Texte trop long : 3 000 lignes au plus.",
    MEETING_FILE_TOO_BIG: "Fichier trop gros : 5 Mo et 50 pages au plus.",
    MEETING_FILE_UNREADABLE:
      "Fichier illisible : dépose le PDF du chronométreur ou la page de résultats enregistrée (.html).",
    PROGRAM_PDF_UNREADABLE:
      "Ce fichier n'est pas un PDF lisible. Donne le PDF des listes de départ, ou colle leur texte.",
    PROGRAM_PDF_NO_TEXT:
      "Ce PDF ne contient pas de texte (un scan ?) : rien n'est créé. Donne un autre PDF ou colle le texte.",
    PROGRAM_PDF_NO_EVENT:
      "Aucune épreuve reconnue dans ce texte : vérifie que c'est bien la liste de départ.",
    PROGRAM_PDF_TOO_LONG:
      "Fichier trop gros ou trop long : 5 Mo, 50 pages et 5 000 lignes au plus.",
    PROGRAM_NOT_SETTLED: "Il reste un point à régler dans l'aperçu : rien n'est créé.",
    PROGRAM_TOO_MANY_ATHLETES:
      "1 000 athlètes nouveaux au plus par import : laisse des épreuves de côté, puis redonne le PDF pour elles.",
    PROGRAM_TOO_MANY_ENTRANTS: `${MAX_START_LIST} engagés au plus par épreuve : ignore celle qui en a plus, puis ajoute-la à la main avec ${MAX_START_LIST} engagés au plus.`,
    PROGRAM_TOO_MANY_FINALS:
      "100 épreuves au plus par import : laisse des épreuves de côté, puis redonne le PDF pour elles.",
    PROGRAM_NOTHING_TO_DO: "Rien à créer : toutes les épreuves sont ignorées ou déjà verrouillées.",
    PROGRAM_DUPLICATE:
      "Création refusée : le programme ou le catalogue a changé entre-temps. Relis le PDF.",
    PROGRAM_ABSENT_IN_PODIUM:
      "Un absent est dans le podium d'un joueur : il reste sur la liste de départ.",
    PROGRAM_INVALID: "Programme refusé par le serveur : relis le PDF et recommence.",
    PROGRAM_NOTHING_TO_UNDO: "Aucun import de programme à annuler pour cette compétition.",
    PROGRAM_UNDO_PREDICTED:
      "Des joueurs ont déjà pronostiqué : le programme ne peut plus être annulé en entier.",
    MEETING_INVALID: "Donne un nom (120 caractères au plus), une date et un niveau au meeting.",
    MEETING_CREATE_INVALID:
      "Création refusée : un nom est déjà au catalogue, ou le pays ou le sexe manque dans la liste.",
    MEETING_NONE_LINKED: "Aucun athlète relié au catalogue : rien à enregistrer.",
    MEETING_NOT_FOUND: "Ce meeting n'existe plus.",
    MEETING_RESULTS_KEPT:
      "Ce meeting a déjà ses résultats : une liste de départ ne les remplace pas.",
    MEETING_UNDO_CHANGED: "Annulation impossible : un athlète créé est déjà utilisé ailleurs.",
    RACE_COUNT_INVALID: "Le nombre de courses va de 0 à 30.",
    RACE_HISTORY_UNAVAILABLE: "Les courses n'ont pas pu être chargées. Réessaie.",
    ATHLETE_WIKIDATA_TAKEN: "Cet élément Wikidata est déjà relié à un autre athlète.",
    ATHLETE_WORLD_ATHLETICS_TAKEN:
      "Cette fiche World Athletics est déjà reliée à un autre athlète.",
    ATHLETE_WORLD_ATHLETICS_ID_INVALID:
      "Colle l'adresse de la fiche World Athletics de l'athlète, ou le numéro à la fin de cette adresse.",
    RECORD_GAP_NOT_FOUND: "Cet écart est déjà tranché. Recharge la fiche.",
    ATHLETE_IMPORT_EMPTY: "Rien à importer : colle au moins une ligne d'athlète.",
    ATHLETE_IMPORT_TOO_LONG: "500 athlètes au plus par collage : coupe la liste en plusieurs fois.",
    ATHLETE_IMPORT_NOTHING: "Aucune ligne à créer : coche au moins un athlète.",
    ATHLETE_MERGE_SAME: "Choisis un autre athlète que celui à fusionner.",
    ATHLETE_DEDUCE_BUSY:
      "Une autre action sur les disciplines est en cours. Réessaie dans un instant.",
    ATHLETE_PRICE_BUSY: "Une autre action sur les prix est en cours. Réessaie dans un instant.",
    ATHLETE_LINK_BUSY:
      "Une autre action sur les liens Wikidata est en cours. Réessaie dans un instant.",
    ATHLETE_MERGE_CONFLICT:
      "Fusion impossible : les deux athlètes sont dans la même épreuve ou la même équipe Manager.",
    ATHLETE_IN_USE: "Cet athlète est utilisé : il ne peut pas être supprimé.",
    CATALOGUE_UNAVAILABLE: "Le catalogue n'a pas pu être chargé. Réessaie.",
    MANAGER_RULES_INVALID:
      "Ces règles ne permettent pas de jouer : vérifie que les quotas remplissent l'équipe, que titulaires et banc y tiennent, que le diviseur est un entier positif et qu'un mode de clôture est coché.",
    MANAGER_RULES_BUDGET_TOO_LOW:
      "Le budget ne permet pas d'acheter une équipe valide : l'équipe la moins chère du catalogue coûte plus que le budget.",
    MANAGER_RULES_CATALOGUE_TOO_SMALL:
      "Le catalogue ne compte pas assez d'athlètes avec un prix pour remplir une équipe avec ces quotas.",
    MANAGER_RULES_UNAVAILABLE: "Les règles Manager n'ont pas pu être chargées. Réessaie.",
    EXPRESS_UNAVAILABLE: "Les soirées Manager express n'ont pas pu être chargées. Réessaie.",
    EXPRESS_NOT_FOUND: "Cette soirée n'existe pas.",
    EXPRESS_INVALID:
      "Vérifie les réglages : crédits de 5 à 100, de 3 à 5 épreuves, 6 athlètes au plus par épreuve, chaque prix de 1 à 100 crédits.",
    EXPRESS_PUBLISHED: "La soirée est publiée : ses règles et ses prix ne changent plus.",
    EXPRESS_EVENTS: "Il manque des épreuves : choisis-en autant que la soirée en compte.",
    EXPRESS_FAMILIES: "Avec 3 épreuves, il faut un sprint, un demi-fond et un concours.",
    EXPRESS_ATHLETES: "Chaque épreuve doit avoir 5 ou 6 athlètes avec un prix.",
    EXPRESS_LATE: "La première épreuve a commencé : la soirée ne peut plus être publiée.",
    EXPRESS_CHOICE:
      "Les prix ne laissent pas de vrai choix : il faut plusieurs équipes dans le budget et au moins une trop chère.",
    EXPRESS_SIGN_IN: "Connecte-toi pour valider ton équipe.",
    EXPRESS_LOCKED: "La soirée est verrouillée : les équipes ne changent plus.",
    EXPRESS_TEAM_EVENTS: "Choisis un athlète dans chaque épreuve, un seul par épreuve.",
    EXPRESS_TEAM_ATHLETE: "Cet athlète n'est pas proposé pour cette soirée.",
    EXPRESS_WITHDRAWN: "Un athlète de ton équipe est forfait : choisis quelqu'un d'autre.",
    EXPRESS_OVER_BUDGET:
      "Ton équipe dépasse les crédits de la soirée : choisis un athlète moins cher.",
    MERCATO_OPEN: "Le mercato de cette ligue a commencé : les inscriptions sont closes.",
    MANAGER_JOKERS_FROZEN:
      "Le mercato de cette ligue a commencé (ou elle est publique) : ses jokers ne changent plus.",
    MANAGER_LEAVE_MERCATO_OPEN:
      "Le mercato a commencé : tu ne peux plus quitter la ligue, mais un autre joueur peut reprendre ton équipe.",
    MANAGER_DELETE_MERCATO_OPEN: "Le mercato a commencé : la ligue ne peut plus être supprimée.",
    MANAGER_OWNER_CANNOT_LEAVE:
      "Tu as créé cette ligue : tu ne peux pas la quitter, mais tu peux la supprimer avant le mercato.",
    MANAGER_REPLACE_NOT_ALLOWED:
      "Tu ne peux pas faire remplacer ce joueur : seuls lui, l'admin et, s'il ne joue plus, le créateur de la ligue le peuvent.",
    MANAGER_REPLACE_TOO_MANY_SEARCHES: "Trop de recherches d'un coup. Réessaie dans une heure.",
    MANAGER_REPLACE_MERCATO_NOT_OPEN:
      "Le mercato n'a pas commencé : on quitte la ligue, on ne se fait pas remplacer.",
    MANAGER_REPLACE_MEMBER: "Ce joueur est déjà dans la ligue.",
    MANAGER_REPLACE_UNKNOWN_PLAYER: "Aucun joueur disponible avec ce pseudo.",
    MANAGER_REPLACE_PENDING:
      "Une invitation attend déjà sa réponse : annule-la pour inviter quelqu'un d'autre.",
    MANAGER_REPLACE_SEASON_OVER: "La saison est terminée : plus personne ne reprend d'équipe.",
    MANAGER_REPLACE_EXPIRED:
      "Cette invitation n'est plus valable : elle a expiré ou a été annulée.",
    MANAGER_REPLACE_ACTIVE:
      "Ce joueur joue encore : le créateur ne peut faire remplacer qu'un joueur qui ne valide plus ses alignements.",
    MANAGER_REPLACE_REFUSED:
      "Ce joueur a refusé d'être remplacé : il garde son équipe jusqu'à la fin de la prochaine journée.",
    MANAGER_REPLACE_NOTICE:
      "Pas encore : le joueur a encore le temps de refuser. Reviens à la date indiquée.",
    MANAGER_LEAGUE_FULL: "Cette ligue est complète : tous les joueurs prévus sont inscrits.",
    MANAGER_COMPETITIONS_TOO_FEW:
      "Il manque des compétitions : il en faut au moins une de moins que le nombre de joueurs.",
    MANAGER_COMPETITIONS_REFUSED:
      "Une de ces compétitions n'est plus disponible (déjà commencée ou retirée). Recharge la page et choisis à nouveau.",
    MANAGER_COMPETITIONS_UNDER_PLAYERS:
      "La ligue compte déjà plus d'inscrits que ce nombre de joueurs : choisis-en davantage.",
    MANAGER_PLAYERS_INVALID: "Choisis 4, 6, 8 ou 10 joueurs.",
    MERCATO_COMPETITIONS_MISSING:
      "Il ne reste pas assez de compétitions après la fin prévue du mercato : ajoute une compétition, baisse le nombre de joueurs ou raccourcis le mercato.",
    MERCATO_ROUNDS_INVALID: "Choisis une durée de tour de 12, 24, 48 ou 72 heures.",
    MERCATO_PLAYERS_MISSING:
      "Il manque encore des joueurs : le mercato se lance quand tout le monde est là.",
    MANAGER_BID_INVALID: "Une offre est un nombre entier de crédits, au moins 1.",
    MANAGER_BID_BELOW_PRICE: "Une offre est au moins égale au prix de départ de l'athlète.",
    MANAGER_BID_OVER_BUDGET:
      "Tes offres dépasseraient ton budget : baisse une offre ou retire-en une d'abord.",
    MERCATO_NOT_OPEN: "Le mercato de cette ligue n'est pas ouvert : pas d'offre pour l'instant.",
    ATHLETE_NOT_IN_CATALOGUE: "Cet athlète n'est pas dans le catalogue du mercato.",
    ATHLETE_TAKEN: "Cet athlète a déjà été recruté dans cette ligue.",
    ROUND_CLOSING:
      "Le tour d'enchères se termine : les offres rouvrent dans quelques minutes, avec le tour suivant (ou le mercato se clôt).",
    MERCATO_DONE: "Tu as fini ton mercato : tu n'enchéris plus jusqu'au début de la saison.",
    MANAGER_DRAFT_CLOSED:
      "Le tour 1 est fini : ton brouillon n'a pas été validé, il ne compte pas. Enchéris dans le tour en cours.",
    TEAM_NOT_COMPLIANT:
      "Ton équipe n'est pas encore conforme : complète les familles qui manquent avant de finir ton mercato.",
    ROUND_DONE: "Tu as fini ce tour : tes offres sont fixées jusqu'au tour suivant.",
    MANAGER_BIDS_UNAVAILABLE: "Tes offres n'ont pas pu être chargées ou enregistrées. Réessaie.",
    MERCATO_NOT_OVER:
      "Le mercato n'est pas fini : tu aligneras ton équipe une fois qu'il sera clos.",
    LINEUP_LOCKED: "La compétition a commencé : ton alignement est verrouillé.",
    LINEUP_INVALID:
      "Cet alignement ne respecte pas les règles de la ligue : remplis chaque place avec un athlète engagé de ton équipe.",
    LINEUP_BENCH_FULL: "Ton banc est plein : retire un remplaçant avant d'en ajouter un autre.",
    LINEUP_DISCIPLINE_NOT_ENTERED:
      "Un athlète n'est pas engagé dans la discipline choisie : choisis-en une où il est au départ.",
    LINEUP_SUBSTITUTE_NOT_ON_BENCH: "Un remplaçant désigné doit être sur ton banc.",
    LINEUP_SUBSTITUTE_OTHER_FAMILY:
      "Un remplaçant désigné doit être de la même famille que son titulaire.",
    LINEUP_SUBSTITUTE_TWICE: "Un remplaçant ne peut remplacer qu'un seul titulaire.",
    LINEUP_THRESHOLD_WITHOUT_SUBSTITUTE:
      "Un remplacement tactique a besoin d'un remplaçant désigné.",
    LINEUP_THRESHOLD_IMPLAUSIBLE:
      "Ce seuil n'est pas une marque plausible pour la discipline : corrige-le.",
    LINEUPS_UNAVAILABLE: "Ton alignement n'a pas pu être chargé ou enregistré. Réessaie.",
    ROUND_NOT_FOUND: "Ce tour n'est pas encore clos, ou personne n'y a fait d'offre.",
    COMPETITION_NOT_STARTED:
      "La compétition n'a pas commencé : les points Manager se calculent après le verrouillage.",
    MANAGER_SCORES_UNAVAILABLE:
      "Les points Manager n'ont pas pu être chargés ou calculés. Réessaie.",
    MANAGER_SEASON_NOT_STARTED:
      "Le championnat n'a pas commencé : le calendrier est tiré à la clôture du mercato.",
    MATCHDAY_NOT_FOUND: "Cette journée n'existe pas dans le calendrier de la ligue.",
    MANAGER_SEASON_UNAVAILABLE: "Le championnat n'a pas pu être chargé. Réessaie.",
    MANAGER_HONOURS_UNAVAILABLE: "Le palmarès n'a pas pu être chargé. Réessaie.",
    retry: "Réessayer",
  },
  legal: {
    back: "Retour à l'accueil",
    footer: {
      notice: "Mentions légales",
      privacy: "Confidentialité",
      terms: "Conditions d'utilisation",
      contact: "Contact",
      tagline: "Le podcast d'athlé qui te fait pronostiquer les finales.",
      listenPodcast: "Écouter le podcast",
      legalLabel: "Informations légales",
      contactHref: `mailto:${CONTACT_EMAIL}`,
      socialLabel: "FrenchTrack sur les réseaux",
      social: {
        instagram: "Instagram",
        youtube: "YouTube",
        tiktok: "TikTok",
        podcast: "Le podcast",
      },
      opensNewTab: (name: string) => `${name} (nouvel onglet)`,
    },
    /** Draft written by the agent: the owner validates the final text (issue #172). */
    notice: {
      title: "Mentions légales",
      subtitle: "Qui édite French Track Prono et qui l'héberge.",
      sections: [
        {
          heading: "Éditeur",
          body: [
            "French Track Prono est un jeu gratuit de pronostics d'athlétisme proposé par FrenchTrack, podcast d'athlétisme, à titre non professionnel.",
            "Conformément à l'article 1-1 de la loi pour la confiance dans l'économie numérique, l'identité de l'éditeur est communiquée à l'hébergeur.",
          ],
        },
        {
          heading: "Hébergement",
          body: [
            "Le site est hébergé par Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis (vercel.com).",
            "Les données du jeu sont stockées chez Supabase (supabase.com), à Londres (Royaume-Uni).",
          ],
        },
        {
          heading: "Jeu gratuit",
          body: [
            "Aucun argent n'est engagé ni gagné : ce n'est pas un jeu d'argent. Les classements n'ont qu'une valeur amicale.",
            "Les noms des athlètes et les résultats sont des informations publiques. Aucune photo d'athlète n'est utilisée.",
          ],
        },
        {
          id: "contact",
          heading: "Contact",
          body: [`Une question, un bug, une demande sur tes données : ${CONTACT_EMAIL}.`],
        },
      ],
    },
    /** Draft written by the agent (#1341): the owner validates the final text before it ships. */
    terms: {
      title: "Conditions d'utilisation",
      subtitle: "Les règles pour jouer ensemble, simplement.",
      sections: [
        {
          heading: "Le jeu",
          body: [
            "French Track Prono est un jeu de pronostics d'athlétisme proposé par FrenchTrack. Tu pronostiques des podiums et des performances, tu gagnes des points selon les règles du jeu, et tu te compares aux autres joueurs et à tes amis dans des ligues.",
            "Le jeu est réservé aux personnes de 15 ans ou plus.",
          ],
        },
        {
          heading: "Gratuit",
          body: [
            "Le jeu est gratuit. Aucun argent n'est engagé ni gagné : ce n'est pas un jeu d'argent, et les classements n'ont qu'une valeur amicale.",
            "Des options payantes pourront venir plus tard. Elles seraient facultatives, présentées clairement avant tout paiement, et ces conditions seraient mises à jour d'abord.",
          ],
        },
        {
          heading: "Ton compte",
          body: [
            "Un compte par personne, lié à ton adresse e-mail. Tu es responsable de ce qui se fait depuis ton compte : garde l'accès à ta boîte mail pour toi.",
            "Tu peux supprimer ton compte à tout moment depuis Réglages › Compte. Tout disparaît aussitôt.",
          ],
        },
        {
          heading: "Ton pseudo, les fils et le chambrage",
          body: [
            "Le chambrage fait partie du jeu, la méchanceté non. Pas d'insulte, de propos haineux, de harcèlement, de contenu sexuel ou violent, ni d'attaque contre un athlète ou un joueur.",
            "Ton pseudo suit les mêmes règles, et ne se fait pas passer pour quelqu'un d'autre. Pas de publicité ni de lien vers un autre site.",
            "Un message ou un pseudo qui ne respecte pas ces règles peut être retiré sans préavis.",
          ],
        },
        {
          heading: "Les pronos et les points",
          body: [
            "Les points sont calculés selon les règles du jeu publiées dans l'appli, à partir des résultats officiels. En cas d'erreur de saisie, l'équipe corrige le résultat et les points sont recalculés.",
            "Un prono se pose avant l'heure de verrouillage de l'épreuve ; passé cette heure, il ne change plus. Tricher (plusieurs comptes, contourner le verrouillage) est interdit.",
          ],
        },
        {
          heading: "Suspension",
          body: [
            "Si ces règles ne sont pas respectées, l'équipe peut t'avertir, suspendre ton compte 7 ou 30 jours, ou le suspendre sans date de fin. Pendant une suspension, tu ne peux plus jouer ni rejoindre de ligue. Tu vois toujours le motif. Dans les cas graves ou répétés, le compte peut être supprimé.",
            `Tu peux nous écrire à ${CONTACT_EMAIL} pour en savoir plus ou contester.`,
          ],
        },
        {
          heading: "Le service",
          body: [
            "On fait de notre mieux pour que le jeu marche, sans pouvoir le garantir à chaque instant : une panne, une épreuve annulée ou un résultat en retard peuvent arriver.",
            "Les noms des athlètes et les résultats sont des informations publiques ; aucune photo d'athlète n'est utilisée.",
          ],
        },
        {
          heading: "Quand ces conditions changent",
          body: [
            "Elles portent la date de leur version. Si elles changent, l'appli te montre ce qui bouge et te demande de les accepter à nouveau avant de reprendre tes pronos. Si tu refuses, tu peux supprimer ton compte.",
          ],
        },
        {
          id: "contact",
          heading: "Contact",
          body: [`Une question sur ces conditions : ${CONTACT_EMAIL}.`],
        },
      ],
    },
    privacy: {
      title: "Confidentialité",
      subtitle: "Ce qu'on garde sur toi, et comment tout effacer.",
      sections: [
        {
          heading: "Ce qu'on garde",
          body: [
            "Ton adresse e-mail, uniquement pour t'envoyer ton code de connexion. Elle n'est jamais affichée aux autres joueurs.",
            "Ton pseudo et ta tenue (maillot et ses couleurs, animal, numéro de dossard, accessoire), visibles des autres joueurs.",
            "Tes pronos (podiums et perfs), tes points, tes ligues et tes réactions. Tes pronos sont visibles des autres une fois l'épreuve verrouillée.",
            "La date à laquelle tu as confirmé avoir 15 ans ou plus.",
            "La version des conditions d'utilisation et de cette politique que tu as acceptée, et quand : c'est la preuve de ton accord. Tu la vois dans Réglages › Compte › Mes consentements ; elle est effacée avec ton compte.",
            "Si tu actives les notifications : l'adresse d'envoi que ton navigateur nous donne pour cet appareil, supprimée dès que tu les désactives. Les notifications passent par le service de ton navigateur (Google, Apple ou Mozilla), qui les transmet chiffrées sans pouvoir les lire.",
            "Quand tu ouvres une notification envoyée par l'équipe, on ajoute 1 au total des ouvertures de cet envoi. On ne garde pas qui l'a ouverte.",
          ],
        },
        {
          heading: "Pourquoi",
          body: [
            "Pour faire tourner le jeu : te connecter, calculer tes points, afficher les classements. Base légale : l'exécution du service que tu demandes en t'inscrivant.",
            "Pas de publicité, pas de revente, pas de pistage.",
            "Ton téléphone garde aussi deux petits réglages (astuces déjà vues, invitation à installer l'appli). Ils ne quittent jamais ton appareil.",
          ],
        },
        {
          heading: "Cookies",
          body: [
            "Un seul cookie : celui qui garde ta connexion ouverte. Il est indispensable au jeu, c'est pourquoi on ne te demande pas ton accord pour lui.",
            "Aucune mesure d'audience, aucune publicité. Si un jour on en ajoutait, on te demanderait d'abord ton accord.",
          ],
        },
        {
          heading: "Quand cette politique change",
          body: [
            "Elle porte la date de sa version. Si elle change, l'appli te montre ce qui bouge et te demande de l'accepter à nouveau avant de reprendre tes pronos.",
          ],
        },
        {
          heading: "15 ans ou plus",
          body: [
            "Le jeu est réservé aux personnes de 15 ans ou plus, l'âge à partir duquel on peut consentir seul en France au traitement de ses données.",
          ],
        },
        {
          heading: "Combien de temps",
          body: [
            "Tant que ton compte existe. Tu peux le supprimer à tout moment depuis ton profil : tout disparaît aussitôt (profil, pronos, points, réactions, ligues).",
            "Un compte sans aucune activité pendant 2 ans est supprimé, après un e-mail pour te prévenir.",
          ],
        },
        {
          heading: "Tes droits",
          body: [
            `Tu peux consulter, corriger ou effacer tes données, demander à les récupérer et t'opposer à leur traitement, en écrivant à ${CONTACT_EMAIL}.`,
            "Tu peux aussi saisir la CNIL (cnil.fr) si tu estimes que tes droits ne sont pas respectés.",
          ],
        },
        {
          heading: "Sous-traitants",
          body: [
            "Vercel (hébergement du site), Supabase (base de données et connexion, à Londres) et Resend (envoi des e-mails de connexion). Le Royaume-Uni bénéficie d'une décision d'adéquation de la Commission européenne. Pour les États-Unis, les transferts se font avec les garanties prévues par le RGPD (cadre de protection des données UE–États-Unis ou clauses contractuelles types).",
          ],
        },
      ],
    },
  },
} as const;
