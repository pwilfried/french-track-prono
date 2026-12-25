import { readdirSync, readFileSync } from "node:fs";

import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BonusTable } from "@/components/manager/bonus-table";
import { ScaleRules } from "@/components/rules/scale-rules";
import {
  jokerRuleKey,
  jokerValuesOf,
  VALUED_JOKERS,
  type ValuedJoker,
} from "@/domain/joker-values";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";
import { MANAGER_BONUSES, type ManagerRules } from "@/domain/manager-rules";
import { SCALE_KEYS } from "@/domain/scale";

import { gameFunFacts } from "./fun-facts";
import { messages } from "./messages.fr";

/** Every text is compared with plain spaces. */
const plain = (text: string) => text.replace(/ | /g, " ").replaceAll("&#x27;", "'");
const html = (node: ReactNode) => plain(renderToStaticMarkup(node));

const BASE: Record<string, number> = {
  exact_slot: 10,
  wrong_place: 3,
  perfect_podium: 10,
  flair_bonus: 5,
  flair_threshold: 0.2,
  flair_min_players: 20,
  odds_exact: 3,
  odds_one_off: 2,
  odds_two_off: 1,
  mark_exact: 5,
  mark_near: 2,
};

const rules = (
  scale: Record<string, number>,
  jokers: readonly PredictionJoker[] = PREDICTION_JOKERS,
) => html(createElement(ScaleRules, { scale: { ...BASE, ...scale }, jokers }));

/** An unusual value of each rule of the scale, what the rules then say, and what they said. */
const SCALE: Record<string, { value: number; says: string; was: string }> = {
  exact_slot: { value: 7, says: "à la bonne place rapporte 7 points", was: "rapporte 10 points" },
  wrong_place: { value: 4, says: "à une autre place 4 points", was: "à une autre place 3 points" },
  perfect_podium: { value: 13, says: "13 points de bonus", was: "10 points de bonus" },
  flair_bonus: { value: 9, says: "+9 points", was: "+5 points" },
  flair_threshold: { value: 0.35, says: "moins de 35 %", was: "moins de 20 %" },
  flair_min_players: { value: 37, says: "dès 37 pronos", was: "dès 20 pronos" },
  odds_exact: { value: 5, says: "× 5 à la bonne place", was: "× 3 à la bonne place" },
  odds_one_off: { value: 4, says: "× 4 à une place d'écart", was: "× 2 à une place d'écart" },
  odds_two_off: { value: 2, says: "× 2 à deux places", was: "× 1 à deux places" },
  mark_exact: { value: 8, says: "8 points si tu es dans la tolérance", was: "5 points si tu es" },
  mark_near: { value: 6, says: "6 points dans le double", was: "2 points dans le double" },
};

/** An unusual value of each joker, and how the cards write it. */
const JOKERS: Record<ValuedJoker, { value: number; says: string; was: string }> = {
  double: { value: 2.5, says: "×2,5", was: "×2" },
  all_or_nothing: { value: 4.5, says: "×4,5", was: "×3" },
  outsider: { value: 1.5, says: "×1,5", was: "×2" },
  cocorico: { value: 2.5, says: "×2,5", was: "×2" },
  sabotage: { value: 35, says: "35 %", was: "50 %" },
  mirror: { value: 8, says: "+ 8", was: "+ 5" },
  chrono: { value: 27, says: "+ 27", was: "+ 15" },
  captain: { value: 2.5, says: "×2,5", was: "×2" },
  personal_best: { value: 1.5, says: "×1,5", was: "×2" },
  false_start: { value: 65, says: "65 %", was: "50 %" },
  home_advantage: { value: 12, says: "+ 12 %", was: "+ 5 %" },
};

/** Every phrase that tells a player the value of a joker. */
function jokerTexts(joker: ValuedJoker, value: number): string[] {
  const v = jokerValuesOf({ [jokerRuleKey(joker)]: value });
  const league = messages.leagueJokers;
  const manager = messages.managerJokers;
  if (joker in manager.name) {
    const key = joker as "captain" | "false_start" | "home_advantage" | "personal_best";
    return [
      manager.explain(v)[key],
      manager.sentence(v)[key],
      ...(key === "personal_best" ? [manager.recordDone("Awa", v.personal_best)] : []),
    ];
  }
  const key = joker as Exclude<
    ValuedJoker,
    "captain" | "false_start" | "home_advantage" | "personal_best"
  >;
  const placed: Partial<Record<typeof key, string[]>> = {
    sabotage: [league.sabotageAsk(v.sabotage), league.sabotagePlaced("Zoé", v.sabotage)],
    mirror: [league.mirrorPlaced("Zoé", v.mirror), league.mirrorPlacedNoLeader(v.mirror)],
    chrono: [league.chronoPlaced("10,80 s", "0,10 s", v.chrono)],
    cocorico: [league.cocoricoPlaced(["Awa"], true, v.cocorico)],
  };
  return [league.explain(v)[key], league.effect(v)[key], ...(placed[key] ?? [])];
}

const BONUSES = Object.fromEntries(
  MANAGER_BONUSES.map((bonus, i) => [bonus, 31 + i]),
) as ManagerRules["bonuses"];

const manager = messages.rules.manager;
/** Each rule of the Manager a player reads; a new one does not compile without its line. */
const MANAGER: Record<
  Exclude<keyof ManagerRules, "quotas" | "rounds" | "pricing">,
  [string, string]
> = {
  budget: [manager.recruit(73, 9), "73 crédits"],
  minTeamSize: [manager.recruit(73, 9), "au moins 9 athlètes"],
  lineup: [manager.lineup(11, 7, 6, "sprint"), "place 11 titulaires"],
  tablesDivisor: [messages.manager.tables(17), "divisée par 17"],
  bonuses: [html(createElement(BonusTable, { bonuses: BONUSES })), "+38 pts"],
};

describe("player texts follow the settings of the back-office", () => {
  it("has a case for every rule of the scale and every valued joker", () => {
    expect(Object.keys(SCALE)).toEqual([...SCALE_KEYS]);
    expect(Object.keys(JOKERS)).toEqual([...VALUED_JOKERS]);
  });

  it.each(Object.entries(SCALE))("writes an unusual %s in the rules", (key, setting) => {
    const text = rules({ [key]: setting.value });
    expect(text).toContain(setting.says);
    expect(text).not.toContain(setting.was);
  });

  it.each(VALUED_JOKERS)("writes an unusual value of %s in every phrase about it", (joker) => {
    const { value, says, was } = JOKERS[joker];
    for (const text of jokerTexts(joker, value).map(plain)) {
      expect(text).toContain(says);
      // « ×2 » is the start of « ×2,5 ».
      expect(text).not.toMatch(new RegExp(`${was.replace("+", "\\+")}(?![,\\d])`));
    }
  });

  it.each(Object.entries(MANAGER))("writes the Manager %s of the league", (_, [text, says]) => {
    expect(plain(text)).toContain(says);
  });

  it("writes the tolerance and the Chrono margin of a discipline", () => {
    expect(plain(messages.picker.tolerance(0.37, "time"))).toBe("±0,37 s");
    expect(plain(messages.leagueJokers.chronoMargin(0.45, "time"))).toBe("0,45 s");
  });

  it("writes the settings of the championship games and of the club ranking", () => {
    const { rules: team } = messages.nationalTeam;
    expect(team.rare(17, 43)).toContain("Moins de 17 %");
    expect(team.rare(17, 43)).toContain("à partir de 43 joueurs");
    expect(team.bonus(7)).toBe("+7");
    expect(team.finalPoints(23, 4)).toBe("23 à 4");
    expect(messages.pentathlon.worthNumber("47 points", "6 points")).toContain("6 points de moins");
    expect(messages.clubRanking.notRanked("AC Test", 13)).toContain("13");
  });

  it("writes the budget and the events of an express evening", () => {
    const { intro, of } = messages.managerExpressPlay;
    expect(plain(intro("Paris", 4, 83))).toContain("83 crédits");
    expect(plain(intro("Paris", 4, 83))).toContain("4 ");
    expect(plain(of(83))).toBe("sur 83 crédits");
  });

  it("lists every setting of the database in the survey of docs/", () => {
    const survey = readFileSync("docs/player-settings.md", "utf8");
    const sql = readdirSync("supabase/migrations")
      .map((file) => readFileSync(`supabase/migrations/${file}`, "utf8"))
      .join("\n");
    const setters = [...sql.matchAll(/function\s+(?:public\.)?(admin_(?:set|save)_\w+)/g)].map(
      (m) => m[1]!,
    );
    const missing = [...new Set([...setters, ...SCALE_KEYS, ...VALUED_JOKERS.map(jokerRuleKey)])]
      .filter((name) => !survey.includes(`\`${name}\``))
      .sort();
    expect(missing).toEqual([]);
  });
});

describe("a rule at 0 is never told as a gain", () => {
  it("drops the bonus of the perfect podium", () => {
    const text = rules({ perfect_podium: 0 });
    expect(text).not.toContain("de bonus");
    expect(text).toContain("3 × 10 = 30 points");
  });

  it("drops the points of a wrong place", () => {
    expect(rules({ wrong_place: 0 })).not.toContain("à une autre place");
  });

  it("drops the coup de flair, the odds and the marks switched off", () => {
    const text = rules({
      flair_bonus: 0,
      odds_exact: 0,
      odds_one_off: 0,
      odds_two_off: 0,
      mark_exact: 0,
      mark_near: 0,
    });
    for (const id of ["flair", "odds", "marks"]) expect(text).not.toContain(`id="${id}"`);
  });

  it("drops a single odds or mark rule", () => {
    const text = rules({ odds_two_off: 0, mark_near: 0 });
    expect(text).not.toContain("à deux places");
    expect(text).not.toContain("dans le double");
  });

  it("writes one point in the singular", () => {
    expect(rules({ perfect_podium: 1, flair_bonus: 1 })).toMatch(/1 point de bonus.*\+1 point,/);
  });

  it("drops a Manager bonus at 0", () => {
    const text = html(createElement(BonusTable, { bonuses: { ...BONUSES, first: 0 } }));
    expect(text).not.toContain("1re place");
    expect(messages.lineup.first.rulesLines(10, 0).join(" ")).not.toContain("victoire");
  });
});

describe("a joker withdrawn", () => {
  const facts = (jokers: readonly (typeof PREDICTION_JOKERS)[number][], scale = {}) =>
    gameFunFacts({ ...BASE, ...scale }, jokers)
      .map((f) => plain(f.body))
      .join(" ");

  it("leaves the facts, the one still in play keeping its value", () => {
    const text = facts(["double"], { joker_double: 2.5 });
    expect(text).toContain("100 points avec le Double");
    expect(text).not.toContain("Tout ou rien");
    expect(facts([])).not.toContain("joker");
  });

  it("leaves the rules", () => {
    expect(rules({}, ["spy"])).not.toContain("Tout ou rien");
    expect(rules({}, [])).not.toContain('id="joker"');
  });
});

describe("a full league", () => {
  it("names no limit: a public league takes more members than a private one", () => {
    expect(messages.errors.LEAGUE_FULL).not.toMatch(/\d/);
  });
});
