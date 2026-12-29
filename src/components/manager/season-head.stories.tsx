import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { ManagerParticipant } from "@/application/manager-leagues";
import type { SeasonHead } from "@/application/manager-season-head";
import { messages } from "@/app/messages.fr";
import { ErrorNotice } from "@/components/error-notice";
import { SkeletonCard } from "@/components/shell/game-skeleton";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { SeasonHeadBlocks } from "./season-head";

const text = messages.seasonHead;
const NOW = new Date("2026-11-13T12:00:00.000Z");

const zoe = {
  userId: "u1",
  pseudo: "Flèche",
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "gold" as const },
};
const max = {
  userId: "u2",
  pseudo: "Comète",
  outfit: { ...DEFAULT_OUTFIT, number: 12, color: "blue" as const },
};
const ana = {
  userId: "u3",
  pseudo: "Gazelle",
  outfit: { ...DEFAULT_OUTFIT, number: 3, color: "green" as const },
};
const leo = {
  userId: "u4",
  pseudo: "Fusée",
  outfit: { ...DEFAULT_OUTFIT, number: 9, color: "red" as const },
};

const calendar: SeasonHead["calendar"] = [
  {
    round: 1,
    competitionName: "Meeting de Paris",
    startsOn: "2026-11-15",
    bonus: false,
    opponent: max,
    home: true,
    state: "next",
  },
  {
    round: 2,
    competitionName: "Meeting de Lyon",
    startsOn: "2026-11-22",
    bonus: false,
    opponent: ana,
    home: false,
    state: "upcoming",
  },
  {
    round: 3,
    competitionName: "Meeting de Nice",
    startsOn: "2026-11-29",
    bonus: true,
    opponent: null,
    home: null,
    state: "upcoming",
  },
];

/** The mercato is closed, matchday 1 locks in 2 days. */
const beforeFirst: SeasonHead = {
  stage: "before_first",
  next: {
    round: 1,
    bonus: false,
    competitionName: "Meeting de Paris",
    slug: "meeting-de-paris",
    startsOn: "2026-11-15",
    lockAt: "2026-11-15T12:00:00.000Z",
    opponent: max,
    home: true,
    lineup: { state: "todo" },
  },
  previous: null,
  after: null,
  standings: null,
  calendar,
  team: {
    size: 9,
    competitionName: "Meeting de Paris",
    families: [
      { family: "sprint", athletes: 3, entered: 2 },
      { family: "distance", athletes: 2, entered: 1 },
      { family: "jumps", athletes: 2, entered: 2 },
      { family: "throws", athletes: 2, entered: 0 },
    ],
  },
  mercato: { biggest: { name: "Athlète Démo", paid: 34 }, spent: 96, budget: 100 },
  live: null,
  end: null,
};

const played = (state: "played" | "next") =>
  calendar.map((d) => ({
    ...d,
    state: d.round === 1 ? "played" : d.round === 2 ? state : "upcoming",
  })) as SeasonHead["calendar"];

const previous = {
  round: 1,
  homeId: zoe.userId,
  opponent: max,
  myScore: 912,
  theirScore: 540,
  outcome: "win" as const,
};

const standings: SeasonHead["standings"] = {
  rows: [
    { participant: zoe, rank: 1, points: 3, mine: true },
    { participant: ana, rank: 2, points: 3, mine: false },
    { participant: leo, rank: 3, points: 0, mine: false },
  ],
  gap: { kind: "tie", other: ana, by: "scored" },
};

/** Matchday 1 won, matchday 2 locks tomorrow: the lineup of J1 is carried over by default. */
const beforeMatchday: SeasonHead = {
  ...beforeFirst,
  stage: "before_matchday",
  next: {
    ...beforeFirst.next!,
    round: 2,
    competitionName: "Meeting de Lyon",
    slug: "meeting-de-lyon",
    startsOn: "2026-11-14",
    lockAt: "2026-11-14T12:00:00.000Z",
    opponent: ana,
    home: false,
    lineup: { state: "carried", fromRound: 1 },
  },
  previous,
  standings,
  calendar: played("next"),
  team: null,
  mercato: null,
};

/** Matchday 1 just computed: a rout, up to 1st place. */
const afterMatchday: SeasonHead = {
  ...beforeMatchday,
  stage: "after_matchday",
  next: { ...beforeMatchday.next!, lockAt: "2026-11-20T12:00:00.000Z", startsOn: "2026-11-20" },
  after: {
    ...previous,
    rout: true,
    points: 3,
    rank: 1,
    move: 2,
    top: { name: "Athlète Démo", points: 412 },
    flop: { name: "Autre Athlète", points: 38 },
  },
};

function decorator(className: string) {
  return function Frame(Story: () => React.ReactNode) {
    return (
      <div className={`w-[390px] p-4 ${className}`}>
        <Story />
      </div>
    );
  };
}

const meta = {
  title: "Manager/SeasonHead",
  component: SeasonHeadBlocks,
  args: { leagueId: "L", head: beforeFirst, now: NOW },
  // « Actualiser » uses the app router (#1170).
  parameters: { nextjs: { appDirectory: true } },
  decorators: [decorator("bg-background text-foreground")],
} satisfies Meta<typeof SeasonHeadBlocks>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before matchday 1: its countdown and lineup, the team in brief, the calendar, the mercato. */
export const BeforeFirstMatchday: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const next = within(canvas.getByRole("region", { name: text.matchday(1, "Meeting de Paris") }));
    await expect(next.getByRole("timer")).toHaveTextContent(messages.countdown.locksIn("2 j"));
    await expect(next.getByLabelText(text.duelLabel("Comète", true))).toBeVisible();
    await expect(next.getByText(text.lineup.todo)).toBeVisible();
    await expect(next.getByRole("link", { name: text.lineupDo })).toHaveAttribute(
      "href",
      "/manager/L/alignement/meeting-de-paris",
    );
    const team = within(canvas.getByRole("region", { name: text.teamTitle }));
    await expect(team.getByText(text.nobodyEntered.throws("Meeting de Paris"))).toBeVisible();
    const days = within(canvas.getByRole("list", { name: text.calendarTitle })).getAllByRole(
      "listitem",
    );
    await expect(days).toHaveLength(3);
    await expect(days[0]).toHaveAttribute("aria-current", "step");
    await expect(days[2]).toHaveTextContent(text.bonusTag);
    const mercato = within(canvas.getByRole("region", { name: text.mercatoTitle }));
    await expect(mercato.getByText(text.biggestValue("Athlète Démo", 34))).toBeVisible();
    await expect(mercato.getByText(text.spentValue(96, 100))).toBeVisible();
    await expect(mercato.getByRole("link", { name: messages.mercatoReview.title })).toHaveAttribute(
      "href",
      "/manager/L/mercato",
    );
    await expect(canvas.queryByRole("region", { name: text.standingsTitle })).toBeNull();
  },
};

/** Before a matchday: the next one first, the last result under it, the mini standings. */
export const BeforeMatchday: Story = {
  args: { head: beforeMatchday },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const next = within(canvas.getByRole("region", { name: text.matchday(2, "Meeting de Lyon") }));
    await expect(next.getByText(text.lineup.carried(1))).toBeVisible();
    await expect(next.getByRole("link", { name: text.lineupDo })).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: text.previousLabel(1, "win", "Comète", 912, 540) }),
    ).toHaveAttribute("href", "/manager/L/confrontation/1/u1");
    const table = within(canvas.getByRole("region", { name: text.standingsTitle }));
    await expect(table.getAllByRole("listitem")[0]).toHaveAttribute("aria-current", "true");
    await expect(table.getByText(text.gap.tie("Gazelle", "scored"))).toBeVisible();
    await expect(table.getByRole("link", { name: text.seeAll })).toHaveAttribute(
      "href",
      "/manager/L/classement",
    );
    await expect(canvas.queryByRole("region", { name: text.teamTitle })).toBeNull();
  },
};

/** A validated lineup: « Modifier mon alignement ». */
export const LineupValidated: Story = {
  args: {
    head: { ...beforeMatchday, next: { ...beforeMatchday.next!, lineup: { state: "validated" } } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.lineup.validated)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.lineupEdit })).toBeVisible();
  },
};

/** After a matchday: the verdict, the rout, the points won, the place up, top and flop. */
export const AfterMatchday: Story = {
  args: { head: afterMatchday },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const after = within(
      canvas.getByRole("region", { name: text.afterTitle(1, "Meeting de Paris") }),
    );
    await expect(after.getByText(text.outcome.win)).toBeVisible();
    await expect(after.getByText(text.rout)).toBeVisible();
    await expect(after.getByText(text.score(912, 540))).toBeVisible();
    await expect(after.getByText(text.championshipPoints(3).replace(/\u00a0/g, " "))).toBeVisible();
    await expect(after.getByText(text.moveLabel(2))).toBeInTheDocument();
    await expect(after.getByText(text.move(2))).toBeVisible();
    await expect(after.getByText("Athlète Démo")).toBeVisible();
    await expect(after.getByText("Autre Athlète")).toBeVisible();
    await expect(after.getByRole("link", { name: text.toDuel })).toHaveAttribute(
      "href",
      "/manager/L/confrontation/1/u1",
    );
    // The next matchday follows; the last result is told once only.
    await expect(
      canvas.getByRole("region", { name: text.matchday(2, "Meeting de Lyon") }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("link", { name: text.previousLabel(1, "win", "Comète", 912, 540) }),
    ).toBeNull();
  },
};

/** A defeat, down two places, out of the top 3: the one just ahead shows too. */
export const DefeatOutOfTop: Story = {
  args: {
    head: {
      ...afterMatchday,
      after: {
        ...afterMatchday.after!,
        outcome: "loss",
        myScore: 540,
        theirScore: 600,
        rout: false,
        points: 0,
        rank: 5,
        move: -2,
        flop: null,
      },
      standings: {
        rows: [
          { participant: ana, rank: 1, points: 9, mine: false },
          { participant: leo, rank: 2, points: 7, mine: false },
          { participant: max, rank: 3, points: 6, mine: false },
          {
            participant: { ...max, userId: "u5", pseudo: "Éclair" },
            rank: 4,
            points: 4,
            mine: false,
          },
          { participant: zoe, rank: 5, points: 3, mine: true },
        ],
        gap: { kind: "behind", other: { ...max, userId: "u5", pseudo: "Éclair" }, points: 1 },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.outcome.loss)).toBeVisible();
    await expect(canvas.queryByText(text.rout)).toBeNull();
    await expect(canvas.getByText(text.moveLabel(-2))).toBeInTheDocument();
    const table = within(canvas.getByRole("region", { name: text.standingsTitle }));
    await expect(table.getAllByRole("listitem")).toHaveLength(5);
    await expect(table.getByText(text.gap.behind(1, "Éclair"))).toBeVisible();
  },
};

/** Matchday 2 locked, 9 finals of 16 with their result (#1170). */
const live: SeasonHead = {
  ...beforeMatchday,
  stage: "live",
  next: {
    ...beforeMatchday.next!,
    round: 3,
    competitionName: "Meeting de Nice",
    slug: "meeting-de-nice",
    bonus: true,
    opponent: null,
    home: null,
    lineup: { state: "todo" },
  },
  live: {
    round: 2,
    bonus: false,
    competitionName: "Meeting de Lyon",
    slug: "meeting-de-lyon",
    opponent: ana,
    homeId: ana.userId,
    myScore: 412,
    theirScore: 380,
    events: { done: 9, total: 16 },
    updatedAt: "2026-11-13T19:42:00.000Z",
    athletes: [
      {
        name: "Athlète Démo",
        discipline: "100 m",
        result: { mark: "11.02", status: "ok", place: 2, points: 24 },
        startsAt: "2026-11-13T18:10:00.000Z",
        replaces: null,
      },
      {
        name: "Remplaçante Démo",
        discipline: "Longueur",
        result: { mark: "6.41", status: "ok", place: 4, points: 18 },
        startsAt: "2026-11-13T17:30:00.000Z",
        replaces: "Autre Athlète",
      },
      {
        name: "Lanceuse Démo",
        discipline: "Poids",
        result: null,
        startsAt: "2026-11-13T20:15:00.000Z",
        replaces: null,
      },
    ],
  },
};

/** Matchday 3 is a bonus one, its lock tomorrow: no opponent, those entered by family. */
const bonus: SeasonHead = {
  ...beforeMatchday,
  stage: "bonus",
  next: {
    ...beforeMatchday.next!,
    round: 3,
    bonus: true,
    competitionName: "Meeting de Nice",
    slug: "meeting-de-nice",
    opponent: null,
    home: null,
    lineup: { state: "todo" },
  },
  team: { ...beforeFirst.team!, competitionName: "Meeting de Nice" },
  calendar: played("played"),
};

const row = (
  participant: ManagerParticipant,
  rank: number,
  wins: number,
  draws: number,
  losses: number,
  more: { mine?: boolean; champion?: boolean } = {},
) => ({
  userId: participant.userId,
  participant,
  rank,
  played: wins + draws + losses,
  wins,
  draws,
  losses,
  scored: 0,
  conceded: 0,
  difference: 0,
  points: wins * 3 + draws,
  mine: false,
  champion: false,
  ...more,
});

/** Every matchday computed: zoe is champion. */
const over: SeasonHead = {
  ...beforeMatchday,
  stage: "over",
  next: null,
  previous: null,
  live: null,
  end: {
    champion: zoe,
    titleChange: null,
    rank: 1,
    players: 4,
    wins: 4,
    draws: 1,
    losses: 1,
    points: 13,
    rows: [
      row(zoe, 1, 4, 1, 1, { mine: true, champion: true }),
      row(ana, 2, 3, 1, 2),
      row(leo, 3, 2, 0, 4),
      row(max, 4, 1, 0, 5),
    ],
    managerPoints: 4820,
    biggestWin: { round: 1, opponent: max, myScore: 912, theirScore: 540 },
    bestAthlete: { name: "Athlète Démo", points: 1240 },
    bestBuy: { name: "Lanceuse Démo", points: 610, paid: 4 },
  },
};

/** « En direct »: the score, 9 finals of 16, « Actualiser », each starter, « entré » for a substitute. */
export const Live: Story = {
  args: { head: live },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = within(canvas.getByRole("region", { name: text.matchday(2, "Meeting de Lyon") }));
    await expect(card.getByText(text.liveBadge)).toBeVisible();
    await expect(card.getByLabelText(text.liveScoreLabel(412, "Gazelle", 380))).toBeVisible();
    await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "9");
    await expect(
      card.getByText(`${text.liveProgress(9, 16)}, ${text.updatedAt("2026-11-13T19:42:00.000Z")}`),
    ).toBeVisible();
    await expect(card.getByText(/20:42/)).toBeVisible();
    await expect(card.getByRole("button", { name: text.refresh })).toBeEnabled();
    await expect(card.getByText(text.athletePoints(24).replace(/\u00a0/g, " "))).toBeVisible();
    await expect(card.getByText(text.enteredTag)).toBeVisible();
    await expect(card.getByText(text.replaces("Autre Athlète"))).toBeVisible();
    await expect(card.getByText(text.upcoming("2026-11-13T20:15:00.000Z"))).toBeVisible();
    await expect(card.getByRole("link", { name: text.matchSheet })).toHaveAttribute(
      "href",
      "/manager/L/confrontation/2/u3",
    );
    // The next matchday follows the live one, to line up for it.
    const regions = canvas.getAllByRole("region");
    await expect(regions[0]).toHaveAccessibleName(text.matchday(2, "Meeting de Lyon"));
    await expect(regions[1]).toHaveAccessibleName(text.bonusMatchday(3, "Meeting de Nice"));
  },
};

/** Live with no result yet and nobody lined up. */
export const LiveEmpty: Story = {
  args: {
    head: {
      ...live,
      live: {
        ...live.live!,
        myScore: 0,
        theirScore: 0,
        events: { done: 0, total: 16 },
        athletes: [],
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.noStarter)).toBeVisible();
    await expect(canvas.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  },
};

/** « Journée 3, bonus »: no opponent, the countdown, the lineup and those entered by family. */
export const BonusMatchday: Story = {
  args: { head: bonus },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = within(
      canvas.getByRole("region", { name: text.bonusMatchday(3, "Meeting de Nice") }),
    );
    await expect(card.getByText(text.bonusText)).toBeVisible();
    await expect(card.getByRole("timer")).toBeVisible();
    await expect(card.getByRole("link", { name: text.lineupDo })).toHaveAttribute(
      "href",
      "/manager/L/alignement/meeting-de-nice",
    );
    const team = within(canvas.getByRole("region", { name: text.teamTitle }));
    await expect(team.getByText(text.enteredIn("Meeting de Nice"))).toBeVisible();
  },
};

/** The end of the season: the champion, the final standings, « Ta saison », the links. */
export const SeasonEnd: Story = {
  args: { head: over },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = within(canvas.getByRole("region", { name: messages.managerSeasonEnd.champion }));
    await expect(card.getByText(text.endRecord(4, 1, 1, 13).replace(/\u00a0/g, " "))).toBeVisible();
    await expect(card.getByRole("link", { name: text.seeSeasonEnd })).toHaveAttribute(
      "href",
      "/manager/L/fin-de-saison",
    );
    const table = within(
      canvas.getByRole("region", { name: messages.managerSeasonEnd.standingsTitle }),
    );
    await expect(table.getAllByRole("row")).toHaveLength(5);
    const mine = within(canvas.getByRole("region", { name: text.yourSeason }));
    await expect(mine.getByText(text.biggestWinValue(912, 540, "Comète", 1))).toBeVisible();
    await expect(
      mine.getByText(text.bestBuyValue("Lanceuse Démo", 610, 4).replace(/\u00a0/g, " ")),
    ).toBeVisible();
    await expect(mine.getByRole("link", { name: messages.mercatoReview.title })).toHaveAttribute(
      "href",
      "/manager/L/mercato",
    );
    await expect(mine.getByRole("link", { name: messages.team.link })).toHaveAttribute(
      "href",
      "/manager/L/equipe",
    );
  },
};

/** Not the champion: the final place and who won; no win, nobody scored. */
export const SeasonEndNotChampion: Story = {
  args: {
    head: {
      ...over,
      end: {
        ...over.end!,
        champion: ana,
        rank: 3,
        wins: 0,
        draws: 1,
        losses: 5,
        points: 1,
        rows: [
          row(ana, 1, 4, 1, 1, { champion: true }),
          row(leo, 2, 3, 1, 2),
          row(zoe, 3, 0, 1, 5, { mine: true }),
        ],
        biggestWin: null,
        bestAthlete: null,
        bestBuy: null,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: messages.managerSeasonEnd.place(3, 4) }),
    ).toBeVisible();
    await expect(canvas.getByText(messages.managerSeasonEnd.championOf("Gazelle"))).toBeVisible();
    await expect(canvas.getByText(text.noWin)).toBeVisible();
    await expect(canvas.getByText(text.noBestBuy)).toBeVisible();
  },
};

/** A corrected result gave the title to someone else (#3012): the former champion reads why. */
export const SeasonEndCorrected: Story = {
  args: {
    head: {
      ...over,
      end: {
        ...over.end!,
        champion: ana,
        titleChange: { former: zoe, mine: "lost" },
        rank: 2,
        rows: [row(ana, 1, 4, 1, 1, { champion: true }), row(zoe, 2, 3, 1, 2, { mine: true })],
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Résultat corrigé : Gazelle passe devant toi et prend le titre."),
    ).toBeVisible();
  },
};

/** The new champion, whose predecessor left; then a member who is neither. */
export const SeasonEndCorrectedForOthers: Story = {
  render: (args) => (
    <div className="flex flex-col gap-5">
      {(["won", null] as const).map((mine) => (
        <SeasonHeadBlocks
          key={String(mine)}
          {...args}
          head={{
            ...over,
            end: { ...over.end!, titleChange: { former: mine ? null : ana, mine } },
          }}
        />
      ))}
    </div>
  ),
  args: { head: over },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Résultat corrigé : le titre te revient.")).toBeVisible();
    await expect(canvas.getByText(/prend le titre à la place de Gazelle\.$/)).toBeVisible();
  },
};

/** Dark theme: the live card and the end of the season. */
export const DarkLive: Story = {
  args: { head: live },
  decorators: [decorator("dark bg-background text-foreground")],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.liveBadge)).toBeVisible();
  },
};

export const DarkSeasonEnd: Story = {
  args: { head: over },
  decorators: [decorator("dark bg-background text-foreground")],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.yourSeason)).toBeVisible();
  },
};

/** Long names wrap in the live card and at the end of the season. */
export const LongTextLiveAndEnd: Story = {
  render: (args) => (
    <div className="flex flex-col gap-5">
      <SeasonHeadBlocks
        {...args}
        head={{
          ...live,
          live: {
            ...live.live!,
            competitionName: "Meeting international de la Vallée de la Haute-Testrivière",
            opponent: { ...ana, pseudo: "Comètesupersoniquedu3000steeple" },
            athletes: live.live!.athletes.map((a) => ({
              ...a,
              name: "Athlète au nom vraiment très long Démo-Exemple",
              replaces: a.replaces && "Autre athlète au nom vraiment très long",
            })),
          },
        }}
      />
      <SeasonHeadBlocks
        {...args}
        head={{
          ...over,
          end: {
            ...over.end!,
            biggestWin: {
              ...over.end!.biggestWin!,
              opponent: { ...max, pseudo: "Fléchedargentdu400mhaies" },
            },
            bestBuy: {
              name: "Athlète au nom vraiment très long Démo-Exemple",
              points: 1250,
              paid: 12,
            },
          },
        }}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const region of within(canvasElement).getAllByRole("region")) {
      await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
    }
  },
};

/** Empty: a team without athletes, nothing bought, a bonus matchday next. */
export const Empty: Story = {
  args: {
    head: {
      ...beforeFirst,
      next: { ...beforeFirst.next!, bonus: true, opponent: null, home: null },
      team: {
        ...beforeFirst.team!,
        size: 0,
        families: beforeFirst.team!.families.map((f) => ({ ...f, athletes: 0, entered: 0 })),
      },
      mercato: { biggest: null, spent: 0, budget: 100 },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.bonusText)).toBeVisible();
    await expect(canvas.getByText(text.teamSize(0))).toBeVisible();
    await expect(canvas.getAllByText(/^Aucun .* engagé à /)).toHaveLength(4);
    await expect(canvas.getByText(text.noBuy)).toBeVisible();
  },
};

/** While the league loads: the page skeleton. */
export const Loading: Story = {
  render: () => (
    <PageSkeleton label={messages.loading.manager}>
      <SkeletonCard className="h-64" />
      <SkeletonCard className="h-40" />
    </PageSkeleton>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-hidden]")).not.toBeNull();
  },
};

/** The season could not be read: the notice, the rest of the league stays. */
export const ErrorState: Story = {
  render: () => (
    <ErrorNotice retryHref="/manager/L" message={messages.errors.MANAGER_SEASON_UNAVAILABLE} />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(messages.errors.MANAGER_SEASON_UNAVAILABLE),
    ).toBeVisible();
  },
};

/** Long names wrap inside the 390 px screen. */
export const LongText: Story = {
  args: {
    head: {
      ...afterMatchday,
      next: {
        ...afterMatchday.next!,
        competitionName: "Meeting international de la Vallée de la Haute-Testrivière",
        opponent: { ...ana, pseudo: "Comètesupersoniquedu3000steeple" },
      },
      after: {
        ...afterMatchday.after!,
        opponent: { ...max, pseudo: "Fléchedargentdu400mhaies" },
        top: { name: "Athlète au nom vraiment très long Démo-Exemple", points: 1250 },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const root = canvasElement.firstElementChild as HTMLElement;
    for (const region of within(canvasElement).getAllByRole("region")) {
      await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
    }
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** Dark theme (the system setting): the night-blue cards keep their contrast. */
export const Dark: Story = {
  args: { head: afterMatchday },
  decorators: [decorator("dark bg-background text-foreground")],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole("region").length).toBeGreaterThan(2);
  },
};
