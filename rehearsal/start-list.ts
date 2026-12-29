// The start list of an invented meeting, in the order and with the mess of a real one. A clean
// program first, then each flaw of FLAWS changes it: to rehearse a new one, add an entry there.
import {
  EVENTS,
  FIRST_FREE_SURNAME,
  HOMONYMS,
  NICKNAMED,
  eventOf,
  inventAthlete,
  knownOf,
  newOf,
  type Athlete,
  type EventModel,
  type Unit,
} from "./catalogue";
import { createDraw } from "./draw";

/** One line of the PDF: an athlete as printed ("ZORVANDIL Bruno"). An empty cell is "". */
export type Entry = {
  lane: string;
  name: string;
  country: string;
  born: string;
  pb: string;
  sb: string;
  ranking: string;
  pacer: boolean;
};
export type Team = { country: string; nation: string; runners: string[] };

export type Race = {
  title: string;
  /** What is printed left of "Start Time:": "" for a final, "Heat 1", "B". */
  round: string;
  /** "HH:mm", the stadium's time. */
  time: string;
  entries: Entry[];
  teams: Team[];
  unit: Unit;
  /** A usual mark, in hundredths. */
  mark: number;
  /** What a careful admin does with it: play it, or leave it out. */
  played: boolean;
  /** The flaw that added or changed it, for the journal. */
  flaws: string[];
};

export type Meeting = {
  name: string;
  /** The city printed, and its label in the import screen. */
  city: string;
  cityInApp: string;
  zone: string;
  country: string;
  /** YYYY-MM-DD */
  day: string;
  races: Race[];
};

const WORDS = { F: "Women", M: "Men", X: "Mixed" } as const;
const titleOf = (event: EventModel) => `${event.title} ${WORDS[event.gender]}`;

function entryOf(athlete: Athlete, lane: number, ranking: number): Entry {
  return {
    lane: String(lane),
    name: `${athlete.lastName.toUpperCase()} ${athlete.firstName}`,
    country: athlete.country,
    born: athlete.born,
    pb: athlete.pb ?? "",
    sb: athlete.sb ?? "",
    ranking: String(ranking),
    pacer: false,
  };
}

const find = (meeting: Meeting, title: string) => {
  const race = meeting.races.find((r) => r.title === title);
  if (!race) throw new Error(`no ${title} in the program`);
  return race;
};

const insertBefore = (meeting: Meeting, before: string, race: Race) =>
  meeting.races.splice(meeting.races.indexOf(find(meeting, before)), 0, race);

/** A race of its own, right before another one, filled with athletes seen nowhere else. */
function addRace(
  meeting: Meeting,
  before: string,
  race: Pick<Race, "title" | "time"> &
    Partial<Race> & { model: string; from: number; count: number },
) {
  const { model, from, count, ...given } = race;
  const event = eventOf(model);
  insertBefore(meeting, before, {
    round: "",
    entries: Array.from({ length: count }, (_, i) =>
      entryOf(inventAthlete(FIRST_FREE_SURNAME + from + i, event), i + 1, 300 + from + i),
    ),
    teams: [],
    unit: event.unit,
    mark: event.mark,
    played: false,
    flaws: [],
    ...given,
  });
}

const RELAY_NAMES = ["ALVO T", "BRENK S", "CORSAN P", "DELVIG M"];
const team = (country: string, nation: string): Team => ({ country, nation, runners: RELAY_NAMES });

function addRelay(
  meeting: Meeting,
  before: string,
  race: Pick<Race, "title" | "time" | "teams" | "played">,
) {
  insertBefore(meeting, before, {
    round: "",
    entries: [],
    unit: "time",
    mark: 3910,
    flaws: [],
    ...race,
  });
}

/** Every flaw seen in a real PDF, on by default: `without` turns some off. The key is the option. */
export const FLAWS = {
  wheelchair: (m) =>
    addRace(m, "1500m Men", {
      title: "1500m Wheelchair Men",
      time: "19:29",
      model: "1500m",
      from: 0,
      count: 5,
      flaws: ["wheelchair"],
    }),
  para: (m) =>
    addRace(m, "400m Hurdles Women", {
      title: "100m Women Para",
      time: "18:12",
      model: "100m",
      from: 5,
      count: 4,
      flaws: ["para"],
    }),
  youthRelay: (m) =>
    addRelay(m, "Pole Vault Men", {
      title: "4x100m Relay U18 Mixed",
      time: "17:41",
      played: false,
      teams: [team("FRA", "France U18"), team("GBR", "Great Britain U18")],
    }),
  relays: (m) => {
    const nations = [
      team("FRA", "France"),
      team("GBR", "Great Britain & N.I."),
      team("NED", "Netherlands"),
      team("GER", "Germany"),
    ];
    addRelay(m, "200m Men", {
      title: "4x100m Relay Women",
      time: "20:32",
      played: true,
      teams: nations,
    });
    addRelay(m, "200m Men", {
      title: "4x100m Relay Men",
      time: "20:41",
      played: true,
      teams: [...nations],
    });
  },
  twoTeamsOneCountry: (m) => {
    const relay = m.races.find((r) => r.title === "4x100m Relay Men");
    // Without the relays, there is no team to double.
    relay?.teams.splice(1, 0, team("FRA", "France U23"));
    relay?.flaws.push("twoTeamsOneCountry");
  },
  nationalRace: (m) =>
    addRace(m, "800m Men", {
      title: "800m National Men",
      time: "18:50",
      model: "800m",
      from: 9,
      count: 6,
      flaws: ["nationalRace"],
    }),
  sideRace: (m) =>
    addRace(m, "100m Women", {
      title: "100m Women",
      round: "B",
      time: "18:36",
      model: "100m",
      from: 15,
      count: 6,
      flaws: ["sideRace"],
    }),
  pacers: (m) => {
    for (const [model, from] of [
      ["800m", 21],
      ["1500m", 22],
    ] as const) {
      const race = find(m, `${model} Men`);
      const pacer = inventAthlete(FIRST_FREE_SURNAME + from, eventOf(model));
      race.entries.push({
        ...entryOf(pacer, race.entries.length + 1, 0),
        ranking: "",
        pacer: true,
      });
      race.flaws.push("pacers");
    }
  },
  sharedLanes: (m) => {
    const race = find(m, "800m Men");
    race.entries.forEach((e, i) => (e.lane = `${8 - Math.floor(i / 2)}-${(i % 2) + 1}`));
    race.flaws.push("sharedLanes");
  },
  /** An empty column moves nothing: a missing SB is never the PB, a ranking never a mark (#2921). */
  emptyColumns: (m) => {
    for (const race of m.races.filter((r) => r.entries.length > 0)) {
      const [noSb, noRanking, , nothing] = race.entries.slice(-4);
      if (noSb) noSb.sb = "";
      if (noRanking) noRanking.ranking = "";
      if (nothing) nothing.pb = nothing.sb = nothing.ranking = "";
      race.flaws.push("emptyColumns");
    }
  },
  particles: (m) => {
    const names: [string, string][] = [
      ["van der KWELTZ", "Bram"],
      ["de la VORNÈZE", "Inès"],
      ["O'DRUSKAN", "Maeve"],
      ["MC PLIMBARD-ROSK", "Jean-Yves"],
    ];
    const races = ["1500m Men", "Long Jump Women", "100m Women", "Javelin Throw Men"];
    races.forEach((title, i) => {
      const race = find(m, title);
      // The last one the app does not know: those it knows keep their name.
      const entry = race.entries.filter((e) => !e.pacer).at(-1)!;
      entry.name = names[i]!.join(" ");
      race.flaws.push("particles");
    });
  },
  bornYearOnly: (m) => {
    const race = find(m, "200m Men");
    race.entries.forEach((e, i) => {
      if (i % 3 === 0) e.born = e.born.slice(-4);
    });
    race.flaws.push("bornYearOnly");
  },
  mile: (m) =>
    addRace(m, "Javelin Throw Men", {
      title: "1 Mile Women",
      time: "20:04",
      model: "1500m",
      from: 24,
      count: 6,
      played: true,
      mark: 26150,
      flaws: ["mile"],
      // The model race is a men's one: first names of women.
      entries: Array.from({ length: 6 }, (_, i) =>
        entryOf(
          inventAthlete(FIRST_FREE_SURNAME + 24 + i, {
            title: "1 Mile",
            discipline: "Mile",
            gender: "F",
            unit: "time",
            mark: 26150,
          }),
          i + 1,
          20 + i,
        ),
      ),
    }),
  /** The same name twice in the app: which one runs the 200 m? */
  homonym: (m) => {
    const race = find(m, "200m Men");
    race.entries.push(entryOf(HOMONYMS[0], race.entries.length + 1, 58));
    race.flaws.push("homonym");
  },
  /** The app knows them by their usual first name (#2924). */
  usualFirstName: (m) => {
    const race = find(m, "Pole Vault Men");
    race.entries.push(
      entryOf(
        { ...NICKNAMED.inApp, firstName: NICKNAMED.passportFirstName },
        race.entries.length + 1,
        2,
      ),
    );
    race.flaws.push("usualFirstName");
  },
} satisfies Record<string, (meeting: Meeting) => void>;
export type Flaw = keyof typeof FLAWS;

/** Start of each final, the stadium's time, in the order of EVENTS. */
const TIMES = ["18:00", "18:06", "18:20", "18:44", "18:58", "19:10", "19:35", "20:15", "20:50"];

export type MeetingOptions = { day: string; seed?: number; without?: Flaw[] };

/** The meeting: the clean program, then every flaw but those of `without`. */
export function inventMeeting({ day, seed = 1, without = [] }: MeetingOptions): Meeting {
  const draw = createDraw(seed);
  const meeting: Meeting = {
    name: "Meeting des Deux Phares",
    city: "London",
    cityInApp: "Londres",
    zone: "Europe/London",
    country: "GBR",
    day,
    races: EVENTS.map((event, index) => ({
      title: titleOf(event),
      round: "",
      time: TIMES[index]!,
      entries: [...knownOf(index), ...newOf(index)].map((a, i) =>
        entryOf(a, i + 1, draw.int(1, 250)),
      ),
      teams: [],
      unit: event.unit,
      mark: event.mark,
      played: true,
      flaws: [],
    })),
  };
  for (const [name, apply] of Object.entries(FLAWS) as [Flaw, (m: Meeting) => void][]) {
    if (!without.includes(name)) apply(meeting);
  }
  return meeting;
}
