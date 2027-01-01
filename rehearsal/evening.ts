// « npm run rehearsal -- evening » (#2369): a full evening, many players at once, on the local base
// only. Predictions and jokers in a rush until the lock, results typed while everybody reads, a
// result corrected, then the last second of a Manager mercato. The players and the admin go through
// the API with the reads and writes of the app (src/infra) and the real limits of their role; what
// the database kept is then compared with what was accepted, and the points with points.ts.
//
// Not played: the pages themselves (Next.js). Times are those of this machine, database and players
// together: they compare steps with each other, they do not predict production (#1987).
import type { SupabaseClient } from "@supabase/supabase-js";

import { sheetPorts } from "../src/app/admin/[slug]/sheet-ports";
import { getLeagueEventResult } from "../src/application/league-event-result";
import { playLeagueJoker } from "../src/application/league-jokers";
import { getLeagueFeed } from "../src/application/league-moments";
import { joinLeague, type League } from "../src/application/leagues";
import { getMySeason } from "../src/application/get-my-season";
import { savePredictionLeagues } from "../src/application/prediction-leagues";
import { getLeagueRanking, getMyLeaguePlaces } from "../src/application/rankings";
import { savePrediction } from "../src/application/save-prediction";
import { saveResultSheet } from "../src/application/save-result-sheet";
import type { PredictionJoker } from "../src/domain/league-jokers";
import { OTHER_ATHLETE } from "../src/domain/podium-draft";
import * as infra from "../src/infra";
import {
  clubRanking,
  leagueTotals,
  lostOrChanged,
  roundWinners,
  type Card,
  type LockedFinal,
} from "./evening-checks";
import { Meter, phoneOf } from "./evening-players";
import {
  ADMIN,
  ATHLETES,
  FINALS,
  MERCATO_PLAYERS,
  ODDS,
  OFFERED,
  OTHER_ODDS,
  clubName,
  competitionSlug,
  createCompetition,
  createMercatos,
  createWorld,
  deleteStep,
  deleteWorld,
  athleteId,
  eventId,
  firstClub,
  isFrench,
  lockFinals,
  mercatoId,
  mercatoOf,
  openMercatos,
  playerId,
  pseudoOf,
  psql,
  startList,
} from "./evening-world";
import { createDraw, type Draw } from "./draw";
import { OTHER, scoreOf, type Joker } from "./points";

/** How long a rush lasts, whatever the number of players: that is what makes a step harder. */
const RUSH_MS = 60_000;
/** Everybody opens the rankings within this time. */
const READING_MS = 30_000;
/** The last changes land around the lock: this long before, this long after. */
const LAST_BEFORE_MS = 3_000;
const LAST_AFTER_MS = 1_000;
const LEAGUE_SIZE = 50;
/** Players of other leagues who try the same code at the same moment. */
const TOO_MANY = 3;

const HANDS: PredictionJoker[][] = [
  ["double", "sabotage", "mirror", "chrono", "cocorico"],
  ["double", "all_or_nothing", "safety_net", "spy", "outsider"],
];
/** The cards as points.ts names them. */
const CARD: Record<PredictionJoker, Joker> = {
  double: "double",
  all_or_nothing: "tout ou rien",
  safety_net: "filet",
  spy: "espion",
  outsider: "outsider",
  cocorico: "cocorico",
  sabotage: "sabotage",
  mirror: "miroir",
  chrono: "chrono",
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
const until = (at: Date | number) => sleep(Number(at) - Date.now());
const range = (count: number, from = 0) => Array.from({ length: count }, (_, i) => from + i);
const markText = (hundredths: number) => (hundredths / 100).toFixed(2);

type Podium = [string, string, string];
type Pick = { podium: Podium; marks: [string, string, string] };
const pickText = (podium: readonly string[], marks: readonly (string | null)[]) =>
  `${podium.join(" ")} ${marks.map((m) => (m ? Number(m) : "-")).join(" ")}`;

/** A podium a player could choose, with odds, and a mark now and then. */
function invent(final: number, draw: Draw): Pick {
  const list = startList(final);
  const { best, gap } = FINALS[final]!;
  const left = range(OFFERED);
  const places = range(3).map(() => left.splice(draw.int(0, left.length - 1), 1)[0]!);
  const podium = places.map((i) => list[i]!) as Podium;
  const marks = places.map((i) =>
    draw.next() < 0.5 ? markText(best + gap * i + draw.int(-10, 10)) : "",
  ) as Pick["marks"];
  if (draw.next() < 0.2) {
    const step = draw.int(0, 2);
    podium[step] = OTHER_ATHLETE;
    marks[step] = "";
  }
  return { podium, marks };
}

type Player = {
  n: number;
  draw: Draw;
  client: SupabaseClient;
  /** The leagues they entered; the cards are played in the first one. */
  leagues: PlayedLeague[];
  hand: PredictionJoker[];
};
type PlayedLeague = League & { members: number[]; rank: number };

/** The last answer « saved » by key, and what was sent since without an answer. */
class Ledger {
  readonly accepted: Record<string, string> = {};
  readonly unanswered: Record<string, string[]> = {};
  note(key: string, value: string, kind: "ok" | "refused" | "failed") {
    if (kind === "ok") {
      this.accepted[key] = value;
      delete this.unanswered[key];
    } else if (kind === "failed") (this.unanswered[key] ??= []).push(value);
  }
}

export type StepReport = {
  players: number;
  problems: string[];
  facts: string[];
  actions: ReturnType<Meter["rows"]>;
  requests: ReturnType<Meter["slowest"]>;
  broken: [string, number][];
  sql: { phase: string; rows: string[][] }[];
  busiestLoopMs: number;
};

/** The statements that held the database the longest since the last reset. */
async function heaviest(phase: string) {
  const rows =
    await psql(`select round(total_exec_time), calls, round(mean_exec_time), round(max_exec_time),
      replace(left(regexp_replace(query, '\\s+', ' ', 'g'), 300), '|', '/')
    from pg_stat_statements s join pg_roles r on r.oid = s.userid
    where r.rolname in ('authenticated', 'anon', 'authenticator') or query like '%cron_run%'
    order by total_exec_time desc limit 6;`);
  await psql("select pg_stat_statements_reset();");
  return { phase, rows };
}

async function playStep(count: number): Promise<StepReport> {
  const meter = new Meter();
  const problems: string[] = [];
  const facts: string[] = [];
  const sql: StepReport["sql"] = [];
  const slug = competitionSlug(count);
  // This process plays everybody: when it is late itself, the times say so.
  let busiestLoopMs = 0;
  let tick = performance.now();
  const pulse = setInterval(() => {
    busiestLoopMs = Math.max(busiestLoopMs, performance.now() - tick - 100);
    tick = performance.now();
  }, 100);

  await createCompetition(count);
  const players: Player[] = range(count, 1).map((n) => ({
    n,
    draw: createDraw(count * 100_000 + n),
    client: phoneOf(n, meter),
    leagues: [],
    hand: [],
  }));
  const playerOf = new Map(players.map((p) => [playerId(p.n), p]));
  // An evening lasts until 6 in the morning.
  const [[today, season] = []] = await psql(`select to_char(d, 'YYYY-MM-DD'), season_of(d)
    from (select ((now() at time zone 'Europe/Paris') - interval '6 hours')::date as d) t;`);
  const seasonSlugs = (
    await psql(`select slug from competitions where season_of(ends_on) = season_of(current_date)
      and slug not like '%-journee-%' and not is_draft order by slug;`)
  ).map(([s]) => s!);

  // --- The leagues: each one full, and a few players too many on the same code --------------------
  const leagues: PlayedLeague[] = await Promise.all(
    range(Math.floor(count / LEAGUE_SIZE)).map(async (rank) => {
      const owner = players[rank * LEAGUE_SIZE]!;
      const league = await infra
        .createSupabaseLeagueRepository(owner.client)
        .create(`Charge Ligue ${count}-${rank + 1}`, [slug], false, [], HANDS[rank % 2]);
      const entered = { ...league, members: [owner.n], rank };
      owner.leagues.push(entered);
      return entered;
    }),
  );
  await Promise.all(
    leagues.flatMap((league, rank) => {
      const block = players.slice(rank * LEAGUE_SIZE + 1, (rank + 1) * LEAGUE_SIZE);
      const others = range(TOO_MANY, 1).map(
        (i) => players[((rank + 1) * LEAGUE_SIZE + i) % players.length]!,
      );
      return [...block, ...others].map(async (player) => {
        const answer = await meter.time("Entrer dans une ligue", () =>
          joinLeague({
            leagues: infra.createSupabaseLeagueRepository(player.client),
          }).execute({ code: league.inviteCode }),
        );
        if (answer.kind !== "ok") return;
        league.members.push(player.n);
        player.leagues.push(league);
      });
    }),
  );
  for (const league of leagues) {
    if (league.members.length !== LEAGUE_SIZE) {
      problems.push(`${league.name}: ${league.members.length} members let in`);
    }
  }
  for (const player of players) {
    const home = player.leagues[0];
    if (home) player.hand = [...HANDS[home.rank % 2]!];
  }

  // --- Predictions, leagues and jokers, until the lock --------------------------------------------
  const podiums = new Ledger();
  const added = new Ledger();
  const played = new Ledger();
  const key = (final: number, ...rest: (string | number)[]) => [final, ...rest].join("/");
  let tooLate = 0;

  const predict = async (player: Player, final: number, taps = 1) => {
    const pick = invent(final, player.draw);
    const execute = () =>
      savePrediction({
        predictions: infra.createSupabasePredictionRepository(player.client),
      }).execute({
        userId: playerId(player.n),
        eventId: eventId(count, final),
        first: pick.podium[0],
        second: pick.podium[1],
        third: pick.podium[2],
        marks: { first: pick.marks[0], second: pick.marks[1], third: pick.marks[2] },
        markUnit: final === 3 ? "distance" : "time",
        markRange: { min: 1, max: 99 },
      });
    const answers = await Promise.all(
      range(taps).map(() => meter.time("Enregistrer un prono", execute)),
    );
    // Two taps at once send the same podium: one answer « saved » is enough to owe it.
    const best =
      answers.find((a) => a.kind === "ok") ??
      answers.find((a) => a.kind === "failed") ??
      answers[0]!;
    const sent = pickText(pick.podium, pick.marks);
    podiums.note(key(final, player.n), sent, best.kind);
    return best.kind === "ok";
  };

  const addToLeagues = async (player: Player, final: number) => {
    const ids = player.leagues.map((l) => l.id).sort();
    if (ids.length === 0) return false;
    const answer = await meter.time("Compter un prono dans ses ligues", () =>
      savePredictionLeagues({
        predictionLeagues: infra.createSupabasePredictionLeagueRepository(player.client),
      }).execute({ eventId: eventId(count, final), leagueIds: ids }),
    );
    added.note(key(final, player.n), ids.join(" "), answer.kind);
    return answer.kind === "ok";
  };

  const playCard = async (player: Player, final: number) => {
    const league = player.leagues[0]!;
    const joker = player.hand[player.draw.int(0, player.hand.length - 1)];
    // The Miroir needs a ranking; before the first result, nobody has one.
    if (!joker || (joker === "mirror" && final === 0)) return null;
    const rivals = league.members.filter((m) => m !== player.n);
    const target = joker === "sabotage" ? playerId(player.draw.pick(rivals)) : null;
    const mark = joker === "chrono" ? (FINALS[final]!.best + player.draw.int(-20, 20)) / 100 : null;
    const answer = await meter.time("Poser un joker", () =>
      playLeagueJoker({ jokers: infra.createSupabaseLeagueJokerRepository(player.client) }).execute(
        {
          leagueId: league.id,
          eventId: eventId(count, final),
          joker,
          target,
          mark,
        },
      ),
    );
    const sent = [joker, target ?? "-", mark === null ? "-" : mark].join(" ");
    played.note(key(final, player.n), sent, answer.kind);
    return answer.kind === "ok" ? joker : null;
  };

  const rush = async (finals: number[]) => {
    const lock = new Date(Date.now() + RUSH_MS);
    await lockFinals(count, finals, lock);
    await Promise.all(
      players.map(async (player) => {
        const { draw } = player;
        await sleep(draw.next() * (RUSH_MS - 15_000));
        for (const final of finals) {
          await meter.time("Ouvrir une finale", () =>
            infra.createSupabaseEventReader(player.client).findBySlug(null, `${slug}-${final + 1}`),
          );
          const asked = Date.now();
          const saved = await predict(player, final, draw.next() < 0.1 ? 2 : 1);
          if (!saved) {
            if (asked < lock.getTime()) tooLate++;
            continue;
          }
          // One in ten forgets to add the prediction to their leagues.
          if (draw.next() < 0.1 || !(await addToLeagues(player, final))) continue;
          if (draw.next() < 0.7) {
            let card = await playCard(player, final);
            // Another card instead; the Espion stays where it is.
            if (card && card !== "spy" && draw.next() < 0.2)
              card = (await playCard(player, final)) ?? card;
            player.hand = player.hand.filter((j) => j !== card);
          }
          if (draw.next() < 0.3) await predict(player, final);
        }
        if (finals.length > 1 && draw.next() < 0.2) await changeProfile(player);
        // Everybody changes their mind once more, around the lock.
        await until(
          lock.getTime() - LAST_BEFORE_MS + draw.next() * (LAST_BEFORE_MS + LAST_AFTER_MS),
        );
        await predict(player, draw.pick(finals));
      }),
    );
    await until(lock.getTime() + LAST_AFTER_MS + 500);
    await checkPredictions(finals);
  };

  // --- Profile: a new outfit, or another club in the middle of the season ------------------------
  const clubOf: Record<string, string> = {};
  for (const { n } of players) {
    const club = (await clubsNow).get(n);
    if (club) clubOf[pseudoOf(n)] = club;
  }
  const changeProfile = async (player: Player) => {
    if (player.draw.next() < 0.5) {
      await meter.time("Changer de tenue", () =>
        infra.createSupabaseOutfitRepository(player.client).save(playerId(player.n), {
          animal: "lievre",
          pattern: "band",
          color: "red",
          patternColor: "gold",
          number: player.draw.int(1, 99),
          accessory: "none",
        }),
      );
      return;
    }
    const club = player.draw.int(1, 12);
    const answer = await meter.time("Changer de club", () =>
      infra.createSupabasePlayerDetailsRepository(player.client).save(playerId(player.n), {
        sex: null,
        disciplines: [],
        clubId: `c2369000-0000-4000-8c00-${String(club).padStart(12, "0")}`,
        familyRanking: false,
      }),
    );
    if (answer.kind === "ok") {
      clubOf[pseudoOf(player.n)] = clubName(club);
      (await clubsNow).set(player.n, clubName(club));
    }
  };

  /** What the database kept of these finals, against the last answers. */
  const keptPodiums: Record<string, string> = {};
  async function checkPredictions(finals: number[]) {
    const ids = finals.map((f) => `'${eventId(count, f)}'`).join(", ");
    const finalOf = new Map(finals.map((f) => [eventId(count, f), f]));
    const saved = await psql(`select event_id, user_id, coalesce(p1::text, '${OTHER_ATHLETE}'),
        coalesce(p2::text, '${OTHER_ATHLETE}'), coalesce(p3::text, '${OTHER_ATHLETE}'), m1, m2, m3,
        p.updated_at >= e.lock_at
      from predictions p join events e on e.id = p.event_id where e.id in (${ids});`);
    for (const [event, user, p1, p2, p3, m1, m2, m3, late] of saved as [string, ...string[]][]) {
      const at = key(finalOf.get(event)!, playerOf.get(user!)!.n);
      if (at in keptPodiums) problems.push(`${at}: two predictions`);
      if (late === "t") problems.push(`${at}: prediction written after the lock`);
      keptPodiums[at] = pickText([p1!, p2!, p3!], [m1!, m2!, m3!]);
    }
    const ofFinals = <T>(record: Record<string, T>) =>
      Object.fromEntries(
        Object.entries(record).filter(([k]) => finals.includes(Number(k.split("/")[0]))),
      );
    const compare = (what: string, ledger: Ledger, kept: Record<string, string>) => {
      const wrong = lostOrChanged(ofFinals(ledger.accepted), ofFinals(kept), ledger.unanswered);
      problems.push(...wrong.map((w) => `${what} ${w}`));
      facts.push(
        `${what} (finales ${finals.map((f) => f + 1).join(", ")}) : ${Object.keys(ofFinals(kept)).length} gardés, ${wrong.length} perdus ou doublés`,
      );
    };
    compare("pronos", podiums, keptPodiums);
    const inLeagues =
      await psql(`select event_id, user_id, string_agg(league_id::text, ' ' order by league_id)
      from league_predictions where event_id in (${ids}) group by 1, 2;`);
    compare(
      "pronos en ligue",
      added,
      Object.fromEntries(
        inLeagues.map(([e, u, l]) => [key(finalOf.get(e!)!, playerOf.get(u!)!.n), l!]),
      ),
    );
    const cards =
      await psql(`select event_id, user_id, kind, coalesce(target_id::text, '-'), coalesce(mark::float8::text, '-')
      from league_joker_plays where event_id in (${ids});`);
    compare(
      "jokers",
      played,
      Object.fromEntries(
        cards.map(([e, u, ...card]) => [
          key(finalOf.get(e!)!, playerOf.get(u!)!.n),
          card.join(" "),
        ]),
      ),
    );
    for (const [e, u, kind, target, mark] of cards) {
      keptCards.push({
        league: playerOf.get(u!)!.leagues[0]!.id,
        final: String(finalOf.get(e!)!),
        player: pseudoOf(playerOf.get(u!)!.n),
        joker: CARD[kind as PredictionJoker],
        ...(target !== "-" ? { jokerFor: pseudoOf(playerOf.get(target!)!.n) } : {}),
        ...(mark !== "-" ? { jokerFor: Number(mark).toFixed(2) } : {}),
      });
    }
    for (const [e, u, l] of inLeagues) {
      for (const league of l!.split(" ")) {
        const of = (keptAdded[league] ??= {});
        (of[String(finalOf.get(e!)!)] ??= new Set()).add(pseudoOf(playerOf.get(u!)!.n));
      }
    }
  }
  const keptCards: (Card & { league: string })[] = [];
  const keptAdded: Record<string, Record<string, Set<string>>> = {};

  // --- The results ---------------------------------------------------------------------------------
  const admin = phoneOf(ADMIN, meter);
  const sheets: { athlete: string; place: number; mark: string }[][] = [];
  const draw = createDraw(count);
  const inventSheet = (final: number) => {
    const { best, gap } = FINALS[final]!;
    // The favourites come first more often than not; two athletes share the third place of final 2.
    const order = startList(final)
      .map((athlete, i) => ({ athlete, score: i + draw.next() * 7 }))
      .sort((a, b) => a.score - b.score);
    return order.map(({ athlete }, i) => {
      const place = final === 1 && i === 3 ? 3 : i + 1;
      return { athlete, place, mark: markText(best + gap * (place - 1)) };
    });
  };
  const sendSheet = async (final: number, action: string) => {
    const answer = await meter.time(action, () =>
      saveResultSheet(sheetPorts(admin)).execute({
        eventId: eventId(count, final),
        competitionSlug: slug,
        final: true,
        unit: final === 3 ? "distance" : "time",
        range: { min: 1, max: 99 },
        lines: sheets[final]!.map(({ athlete, place, mark }) => ({
          athleteId: athlete,
          status: "ok",
          place,
          mark,
          records: [],
        })),
      }),
    );
    if (answer.kind !== "ok") problems.push(`${action}, finale ${final + 1}: ${answer.code}`);
  };

  // --- Everybody reads -----------------------------------------------------------------------------
  const readRankings = async (player: Player, when: string) => {
    const { client } = player;
    const userId = playerId(player.n);
    const ranking = infra.createSupabaseRankingRepository(client);
    const repository = infra.createSupabaseLeagueRepository(client);
    const jokers = infra.createSupabaseLeagueJokerRepository(client);
    await meter.time(`Classement général (${when})`, () =>
      infra
        .createSupabaseRankingPageRepository(client)
        .page({ competitionSlugs: seasonSlugs, previousSlugs: null, offset: 0, limit: 50 }),
    );
    await meter.time(`Ce soir, tous les joueurs (${when})`, () =>
      infra
        .createSupabaseEveningRankingRepository(client)
        .evening({ competitionSlugs: seasonSlugs, today: today!, finalsToday: true }),
    );
    await meter.time(`Tendance d'une finale (${when})`, () =>
      infra.createSupabaseConsensusRepository(client).podiums(eventId(count, 0)),
    );
    await meter.time(`Finale et tous ses pronos (${when})`, () =>
      infra.createSupabaseRevealRepository(client).listForEvent(eventId(count, 0)),
    );
    const league = player.leagues[0];
    if (league) {
      await meter.time(`Classement de ligue (${when})`, () =>
        getLeagueRanking({ ranking, leagues: repository, jokers }).execute({
          leagueId: league.id,
          competitionSlugs: league.competitionSlugs,
          competitionAddedAt: league.competitionAddedAt,
        }),
      );
      await meter.time(`Ma place dans chaque ligue (${when})`, () =>
        getMyLeaguePlaces({ ranking, leagues: repository, jokers }).execute({
          userId,
          leagues: player.leagues,
        }),
      );
      await meter.time(`Dernier résultat de ligue (${when})`, () =>
        getLeagueEventResult({
          reveal: infra.createSupabaseRevealRepository(client),
          leagues: repository,
          jokers,
          ranking,
        }).execute({ leagueId: league.id, eventId: eventId(count, 0), league }),
      );
      await meter.time(`Fil de ligue (${when})`, () =>
        getLeagueFeed({
          moments: infra.createSupabaseLeagueMomentRepository(client),
        }).execute({ leagueId: league.id }),
      );
    }
    await meter.time(`Profil : ma saison (${when})`, () =>
      getMySeason({ season: infra.createSupabaseMySeasonReader(client) }).execute({
        userId,
        competitionSlugs: seasonSlugs,
      }),
    );
  };
  /** The lists of the back-office an admin opens that night, one after the other. */
  const readBackOffice = async () => {
    const league = leagues[0]!.id;
    const lists: [string, string, Record<string, unknown>][] = [
      ["joueurs", "admin_list_players", { p_limit: 50 }],
      ["fiche d'un joueur", "admin_player_file", { p_user: playerId(1) }],
      ["ligues", "admin_list_leagues", {}],
      ["fiche d'une ligue pleine", "admin_league_file", { p_league: league }],
      ["podiums à vérifier", "admin_podium_flags", { p_season: season }],
      ["pouls du jeu", "admin_game_pulse", {}],
      ["saison du jeu", "admin_game_season", { p_season: season }],
      ["statistiques des jokers", "admin_joker_stats", {}],
      ["effets d'une annulation", "admin_event_cancellation", { p_event: eventId(count, 1) }],
      ["faits des trophées", "admin_trophy_facts", { p_season: season }],
      ["stories de la soirée", "admin_evening_story", { p_competition: slug, p_day: today }],
    ];
    for (const [list, name, given] of lists) {
      await meter.time(`Back-office : ${list}`, async () => {
        const { error } = await admin.rpc(name, given);
        if (error) throw new Error(`${error.code} ${error.message}`);
      });
    }
  };

  /** An answer of the API stops at 1,000 rows: whoever comes after would be missing. */
  const checkWholeLists = async () => {
    const lastPlayer = players.at(-1)!;
    const predictions = Object.keys(keptPodiums).filter((at) => at.startsWith("0/")).length;
    const trend = await infra
      .createSupabaseConsensusRepository(lastPlayer.client)
      .podiums(eventId(count, 0));
    compareTotals("pronos dans la tendance", { total: predictions }, { total: trend.length });
    const tonight = await infra
      .createSupabaseEveningRankingRepository(lastPlayer.client)
      .evening({ competitionSlugs: [slug], today: today!, finalsToday: true });
    compareTotals(
      "joueurs dans « Ce soir »",
      { total: Object.keys(general).length },
      { total: tonight.rows.length },
    );
  };

  const everybodyReads = (when: string) =>
    Promise.all(
      players.map(async (player) => {
        await sleep(player.draw.next() * READING_MS);
        await readRankings(player, when);
      }),
    );

  // --- The evening ---------------------------------------------------------------------------------
  sql.push(await heaviest("mise en place"));
  await rush([0]);
  sheets[0] = inventSheet(0);
  await sendSheet(0, "Saisir un résultat");
  await rush([1, 2, 3]);
  sql.push(await heaviest("pronos et jokers"));
  for (const final of [1, 2, 3]) sheets[final] = inventSheet(final);
  await Promise.all([
    everybodyReads("pendant la saisie"),
    (async () => {
      for (const final of [1, 2, 3]) await sendSheet(final, "Saisir un résultat");
      // The winner and the second were swapped on the first sheet.
      const [a, b] = [sheets[0]![0]!, sheets[0]![1]!];
      sheets[0]!.splice(0, 2, { ...b, place: 1, mark: a.mark }, { ...a, place: 2, mark: b.mark });
      await sendSheet(0, "Corriger un résultat");
    })(),
  ]);
  await everybodyReads("après");
  await readBackOffice();
  sql.push(await heaviest("résultats et classements"));
  if (tooLate > 0)
    facts.push(`${tooLate} pronos envoyés avant le verrou et refusés ou sans réponse`);

  // --- The points, worked out apart ----------------------------------------------------------------
  const finals: LockedFinal[] = FINALS.map((_, f) => ({
    name: String(f),
    // The first final is locked and run before the three others, locked together.
    lock: f === 0 ? 1 : 2,
    result: sheets[f]!,
    odds: {
      ...Object.fromEntries(ODDS.map((odds, i) => [startList(f)[i]!, odds])),
      [OTHER]: OTHER_ODDS,
    },
    tolerance: 0.05,
    chronoMargin: f === 3 ? 0.05 : 0.1,
    french: startList(f).filter((_, i) => isFrench(i)),
    predictions: Object.fromEntries(
      players.flatMap(({ n }) => {
        const kept = keptPodiums[key(f, n)]?.split(" ");
        if (!kept) return [];
        const podium = kept.slice(0, 3).map((a) => (a === OTHER_ATHLETE ? OTHER : a)) as Podium;
        const marks = kept.slice(3).map((m) => (m === "-" ? null : Number(m).toFixed(2)));
        return [[pseudoOf(n), { podium, marks }]];
      }),
    ),
  }));
  const general: Record<string, number> = {};
  for (const final of finals) {
    for (const player of Object.keys(final.predictions)) {
      general[player] = (general[player] ?? 0) + scoreOf(final, player).general;
    }
  }
  const compareTotals = (
    what: string,
    wanted: Record<string, unknown>,
    shown: Record<string, unknown>,
  ) => {
    const names = [...new Set([...Object.keys(wanted), ...Object.keys(shown)])];
    const wrong = names.filter((n) => JSON.stringify(wanted[n]) !== JSON.stringify(shown[n]));
    facts.push(`${what} : ${names.length - wrong.length} identiques sur ${names.length}`);
    problems.push(
      ...wrong.map(
        (n) =>
          `${what}, ${n}: ${JSON.stringify(wanted[n])} expected, ${JSON.stringify(shown[n])} shown`,
      ),
    );
  };
  const pages = infra.createSupabaseRankingPageRepository(admin);
  const shown: Record<string, number> = {};
  for (let offset = 0; offset < count; offset += 100) {
    const page = await pages.page({ competitionSlugs: [slug], offset, limit: 100 });
    for (const line of page.lines) shown[line.pseudo] = line.points;
  }
  compareTotals("points au général", general, shown);
  for (const league of leagues) {
    const { client } = players[league.rank * LEAGUE_SIZE]!;
    const rows = await getLeagueRanking({
      ranking: infra.createSupabaseRankingRepository(client),
      leagues: infra.createSupabaseLeagueRepository(client),
      jokers: infra.createSupabaseLeagueJokerRepository(client),
    }).execute({
      leagueId: league.id,
      competitionSlugs: league.competitionSlugs,
      competitionAddedAt: league.competitionAddedAt,
    });
    compareTotals(
      `points de la ligue ${league.rank + 1}`,
      leagueTotals(finals, {
        members: league.members.map(pseudoOf),
        counted: keptAdded[league.id] ?? {},
        cards: keptCards.filter((c) => c.league === league.id),
      }),
      Object.fromEntries(rows.map((r) => [r.pseudo, r.points])),
    );
  }
  const clubs = await pages.clubs({ competitionSlugs: [slug], minPlayers: 3 });
  compareTotals(
    "clubs (joueurs, moyenne, rang)",
    clubRanking(general, clubOf, 3),
    Object.fromEntries(
      clubs.map(({ name, players, average, rank }) => [name, { players, average, rank }]),
    ),
  );

  await checkWholeLists();

  await mercato();
  sql.push(await heaviest("mercato"));

  // --- The mercato: full drafts validated together, then bids until the last second ----------------
  async function mercato() {
    await createMercatos(count);
    const members = players.filter((p) => mercatoOf(p.n) <= Math.floor(count / MERCATO_PLAYERS));
    const bids = new Ledger();
    const team = new Map<number, { athlete: string; amount: number }[]>();
    const answerOf = async (action: string, run: () => Promise<unknown>, good: string) => {
      let said: unknown;
      const answer = await meter.time(action, async () => (said = await run()));
      if (answer.kind !== "ok") return answer.kind;
      if (said === good) return "ok" as const;
      const refused = (refusals[`${action} : ${String(said)}`] ??= { times: 0 });
      refused.times++;
      return "refused" as const;
    };
    const refusals: Record<string, { times: number }> = {};
    await Promise.all(
      members.map(async (player) => {
        await sleep(player.draw.next() * (RUSH_MS - 15_000));
        const league = mercatoId(mercatoOf(player.n));
        await meter.time("Ouvrir le catalogue du mercato", () =>
          infra.createSupabaseManagerCatalogue(player.client).list(league),
        );
        // The members of a league look at the same 120 athletes.
        const wanted = new Set<number>();
        while (wanted.size < 16)
          wanted.add(1 + ((mercatoOf(player.n) * 31 + player.draw.int(0, 119)) % ATHLETES));
        const lines: { athlete: string; amount: number }[] = [];
        for (const n of wanted) {
          const line = { athlete: athleteId(n), amount: 5 + (n % 16) + player.draw.int(0, 5) };
          const placed = await answerOf(
            "Ajouter au brouillon",
            () =>
              infra
                .createSupabaseManagerDrafts(player.client)
                .place(league, line.athlete, line.amount),
            "placed",
          );
          if (placed === "ok") lines.push(line);
        }
        team.set(player.n, lines);
      }),
    );
    const roundEnds = new Date(Date.now() + 30_000);
    await openMercatos(roundEnds);
    await Promise.all(
      members.map(async (player) => {
        const league = mercatoId(mercatoOf(player.n));
        const lines = team.get(player.n)!;
        const answer = await meter.time("Valider un brouillon de 16", () =>
          infra.createSupabaseManagerDrafts(player.client).validate(league),
        );
        if (answer.kind === "ok" && (!Array.isArray(answer.value) || answer.value.length > 0)) {
          problems.push(`draft of ${player.n}: ${JSON.stringify(answer.value)}`);
        }
        for (const line of lines) {
          bids.note(`${player.n}/${line.athlete}`, String(line.amount), answer.kind);
        }
        if (answer.kind !== "ok") return;
        // Three higher bids in the last two seconds, or just too late.
        await until(roundEnds.getTime() - 2_000 + player.draw.next() * 2_300);
        for (const line of lines.slice(0, 3)) {
          const amount = line.amount + player.draw.int(1, 15);
          const kind = await answerOf(
            "Enchérir à la dernière seconde",
            () =>
              infra.createSupabaseManagerBids(player.client).place(league, line.athlete, amount),
            "placed",
          );
          bids.note(`${player.n}/${line.athlete}`, String(amount), kind);
        }
      }),
    );
    await until(roundEnds);
    const from = Date.now();
    const open = `select count(*) from manager_leagues l where name like 'Charge Mercato %'
      and not exists (select 1 from manager_rounds r where r.league_id = l.id);`;
    while (Number((await psql(open))[0]![0]) > 0) {
      await psql("select private.cron_run('manager-rounds');");
      if (Date.now() - from > 120_000) {
        problems.push("the rounds are still open two minutes after their end");
        break;
      }
    }
    facts.push(
      `clôture du tour de ${Math.floor(count / MERCATO_PLAYERS)} ligues : ${Date.now() - from} ms`,
    );
    await Promise.all(
      members.map(async (player) => {
        await sleep(player.draw.next() * 5_000);
        const league = mercatoId(mercatoOf(player.n));
        await meter.time("Découvrir le résultat du tour", async () => {
          await infra.createSupabaseManagerReveals(player.client).roundBids(league, 1);
          await infra.createSupabaseManagerBids(player.client).mine(league);
        });
      }),
    );

    const closed = await psql(`select league_id, user_id, athlete_id, amount,
        to_char(bid_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')
      from manager_round_bids b join manager_leagues l on l.id = b.league_id
      where l.name like 'Charge Mercato %' and round = 1;`);
    const kept = Object.fromEntries(
      closed.map(([, user, athlete, amount]) => [`${playerOf.get(user!)!.n}/${athlete}`, amount!]),
    );
    if (Object.keys(kept).length !== closed.length) problems.push("a bid is kept twice");
    const wrong = lostOrChanged(bids.accepted, kept, bids.unanswered);
    problems.push(...wrong.map((w) => `enchère ${w}`));
    facts.push(`enchères : ${closed.length} gardées, ${wrong.length} perdues ou doublées`);
    const wanted = roundWinners(
      closed.map(([league, user, athlete, amount, at]) => ({
        player: pseudoOf(playerOf.get(user!)!.n),
        athlete: `${league}/${athlete}`,
        amount: Number(amount),
        at: at!,
      })),
    );
    const awards = await psql(`select a.league_id, a.athlete_id, a.user_id, a.amount
      from manager_awards a join manager_leagues l on l.id = a.league_id where l.name like 'Charge Mercato %';`);
    compareTotals(
      "athlètes attribués (joueur, prix)",
      wanted,
      Object.fromEntries(
        awards.map(([league, athlete, user, amount]) => [
          `${league}/${athlete}`,
          { player: pseudoOf(playerOf.get(user!)!.n), amount: Number(amount) },
        ]),
      ),
    );
    const over = await psql(`select a.user_id, sum(a.amount) from manager_awards a
      join manager_leagues l on l.id = a.league_id where l.name like 'Charge Mercato %'
      group by a.league_id, a.user_id, l.rules having sum(a.amount) > (l.rules ->> 'budget')::int;`);
    problems.push(...over.map(([user, sum]) => `${user} spent ${sum} credits`));
    for (const [what, { times }] of Object.entries(refusals)) facts.push(`${what}, ${times} fois`);
  }

  clearInterval(pulse);
  for (const { action, failed } of meter.rows()) {
    for (const [code, times] of Object.entries(failed))
      problems.push(`${action}: ${code}, ${times} times`);
  }
  return {
    players: count,
    problems,
    facts,
    actions: meter.rows(),
    requests: meter.slowest(8),
    broken: [...meter.broken],
    sql,
    busiestLoopMs: Math.round(busiestLoopMs),
  };
}

/** The club of each player, kept from one step to the next: a change of club stays. */
let clubsNow: Promise<Map<number, string>>;
const firstClubs = (players: number) =>
  new Map(
    range(players, 1).flatMap((n) => {
      const club = firstClub(n);
      return club === null ? [] : [[n, clubName(club)] as const];
    }),
  );

const list = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([code, times]) => `${code} × ${times}`)
    .join(", ");

export function reportText(step: StepReport): string {
  const problems = [...new Set(step.problems)];
  return [
    `\n## ${step.players} joueurs : ${problems.length === 0 ? "tient" : `casse (${problems.length})`}\n`,
    ...problems.slice(0, 25).map((p) => `- CASSE : ${p}`),
    ...(problems.length > 25 ? [`- … et ${problems.length - 25} de plus`] : []),
    ...step.facts.map((f) => `- ${f}`),
    "",
    "| Action | Fois | Médiane (ms) | 95 % sous (ms) | Max (ms) | Refus | Sans réponse |",
    "|---|---:|---:|---:|---:|---|---|",
    ...step.actions.map(
      (a) =>
        `| ${a.action} | ${a.times} | ${a.median} | ${a.p95} | ${a.max} | ${list(a.refused)} | ${list(a.failed)} |`,
    ),
    "\nRequêtes les plus lentes (95 %) :",
    ...step.requests.map(
      (r) => `- ${r.p95} ms (médiane ${r.median}, ${r.times} fois) : ${r.request}`,
    ),
    ...step.broken.map(([what, times]) => `- erreur ${what} × ${times}`),
    ...step.sql.flatMap(({ phase, rows }) => [
      `\nBase, ${phase} (total ms, appels, moyenne ms, max ms) :`,
      ...rows.map(
        ([total, calls, mean, max, query]) => `- ${total} | ${calls} | ${mean} | ${max} | ${query}`,
      ),
    ]),
    `\nRetard de la machine qui joue tout le monde : ${step.busiestLoopMs} ms au pire.`,
  ].join("\n");
}

/** Plays the steps in order and stops at the first one that breaks. */
export async function playEvening(
  steps: number[],
  show: (text: string) => void,
): Promise<StepReport[]> {
  const reports: StepReport[] = [];
  const most = Math.max(...steps);
  // The app logs each server error: counted here, a thousand lines would hide the rest.
  const { error } = console;
  console.error = (...said: unknown[]) => {
    if (!String(said[0]).startsWith("supabase request")) error(...said);
  };
  await deleteWorld();
  try {
    await createWorld(most);
    clubsNow = Promise.resolve(firstClubs(most));
    for (const count of steps) {
      const report = await playStep(count);
      reports.push(report);
      show(reportText(report));
      await deleteStep();
      if (report.problems.length > 0) break;
    }
  } finally {
    await deleteWorld();
    console.error = error;
  }
  return reports;
}
