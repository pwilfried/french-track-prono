import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { jokerArt, MANAGER_JOKER_DRAWING } from "@/components/game/joker-drawings";
import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import type { JokerStats } from "@/domain/joker-stats";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";
import { MANAGER_JOKERS } from "@/domain/manager-jokers";

import { JokerBoard, JokerFigures, type JokerView } from "./joker-board";

const QUIET = { played: 0, playedLeagues: 0, measured: 0, points: null, winners: 0 };

/** Invented figures. */
function stats(joker: string, over: Partial<JokerStats> = {}): JokerStats {
  return {
    joker,
    leagues: 198,
    told: 0,
    others: 214,
    played: 1204,
    playedLeagues: 150,
    measured: 1200,
    points: 11.2,
    winners: 732,
    ...over,
  };
}

function view(joker: PredictionJoker, over: Partial<JokerStats> = {}, rare = false): JokerView {
  return {
    joker,
    name: messages.leagueJokers.name[joker],
    effect: messages.leagueJokers.effect(DEFAULT_JOKER_VALUES)[joker],
    art: jokerArt(joker),
    number: PREDICTION_JOKERS.indexOf(joker) + 1,
    total: PREDICTION_JOKERS.length,
    stats: stats(joker, over),
    rare,
    href: `/admin/jokers/pronos/${joker}`,
  };
}

const ON = [
  view("double"),
  view("all_or_nothing", { leagues: 171, played: 388, points: 4.1, measured: 388, winners: 85 }),
  view("spy", { played: 9, playedLeagues: 8, measured: 0, points: null, winners: 0 }, true),
  view("sabotage", { played: 512, points: -6.4, measured: 512, winners: 420 }),
];
const OFF = [
  view("chrono", { leagues: 0, told: 31, others: 183, ...QUIET }),
  view("cocorico", { leagues: 0, told: 31, others: 183, ...QUIET }),
];

/** The server's answer to a change. */
const answers = (result: { error?: ErrorCode }) =>
  fn<(joker: string, active: boolean) => Promise<{ error?: ErrorCode }>>(async () => result);

const meta = {
  title: "Admin/JokerBoard",
  component: JokerBoard,
  args: { off: OFF, on: ON, watch: null, setActive: answers({}) },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JokerBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The figures of each joker; the one hardly played is told in gold. */
export const Figures: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "4 au choix" })).toBeVisible();
    const double = canvas.getByRole("link", { name: /^Double/ });
    await expect(double).toHaveTextContent("Actif dans 198 ligues");
    await expect(double).toHaveTextContent(/1\s204 joués, \+11,2 pts/);
    await expect(double).toHaveTextContent("61 % gagnants");
    await expect(canvas.getByRole("link", { name: /^Sabotage/ })).toHaveTextContent(
      "−6,4 pts chez la cible",
    );
    await expect(canvas.getByRole("link", { name: /^Espion/ })).toHaveTextContent(
      "Joué dans 4 % de ses ligues",
    );
  },
};

/** A joker stopped everywhere (#2378) is put back from its page, never turned on as a new one. */
export const StoppedEverywhere: Story = {
  args: { on: ON.slice(1), stopped: [ON[0]!] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "1 coupé partout" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir Double" })).toHaveAttribute(
      "href",
      "/admin/jokers/pronos/double",
    );
    await expect(canvas.queryByRole("button", { name: "Activer Double" })).toBeNull();
  },
};

/** Turning a joker on: what it changes, then the notice that undoes it. */
export const TurnOnThenUndo: Story = {
  render: function Render(args) {
    const [active, setActive] = useState(false);
    return (
      <JokerBoard
        {...args}
        off={active ? OFF.slice(1) : OFF}
        on={active ? [OFF[0]!, ...ON] : ON}
        watch={active ? "chrono" : null}
        setActive={async (joker, on) => {
          const result = await args.setActive(joker, on);
          setActive(on);
          return result;
        }}
      />
    );
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Un seul à la fois/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Activer Chrono" }));
    const sheet = within(await canvas.findByRole("dialog", { name: "Activer Chrono ?" }));
    await expect(sheet.getByText("31 ligues")).toBeVisible();
    await expect(sheet.getByText("183 ligues")).toBeVisible();
    await userEvent.click(sheet.getByRole("button", { name: "Activer Chrono" }));
    await expect(args.setActive).toHaveBeenLastCalledWith("chrono", true);

    await expect(await canvas.findByText("Chrono est au choix.")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "1 à activer" })).toBeVisible();
    await expect(
      canvas.getByText("Attends les chiffres de Chrono avant le prochain."),
    ).toBeVisible();

    // The notice shows just before the change ends: the button first reads « Annulation en cours… ».
    await userEvent.click(await canvas.findByRole("button", { name: "Annuler l'activation" }));
    await expect(args.setActive).toHaveBeenLastCalledWith("chrono", false);
    await expect(await canvas.findByText("Chrono n'est plus au choix.")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "2 à activer" })).toBeVisible();
  },
};

/** The joker did not turn on: the reason in the sheet, which stays open. */
export const Refused: Story = {
  args: { setActive: answers({ error: "JOKERS_UNAVAILABLE" }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Activer Chrono" }));
    const sheet = within(await canvas.findByRole("dialog", { name: "Activer Chrono ?" }));
    await userEvent.click(sheet.getByRole("button", { name: "Activer Chrono" }));
    await expect(await sheet.findByRole("alert")).toHaveTextContent(
      messages.errors.JOKERS_UNAVAILABLE,
    );
  },
};

/** The Manager's longest names at 320 px (288 px between the margins), before the season's first card. */
export const LongNames: Story = {
  args: {
    off: [],
    on: MANAGER_JOKERS.map((joker, i) => ({
      joker,
      name: messages.managerJokers.name[joker],
      effect: messages.managerJokers.sentence(DEFAULT_JOKER_VALUES)[joker],
      art: MANAGER_JOKER_DRAWING[joker],
      number: i + 1,
      total: MANAGER_JOKERS.length,
      stats: stats(joker, QUIET),
      rare: false,
      href: `/admin/jokers/manager/${joker}`,
    })),
  },
  decorators: [
    (Story) => (
      <div className="w-[288px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Pas encore joué")).toHaveLength(MANAGER_JOKERS.length);
    for (const link of canvas.getAllByRole("link")) {
      await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
    }
  },
};

/** No joker in the catalogue of the game. */
export const Empty: Story = {
  args: { off: [], on: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(messages.leagueJokers.adminEmpty)).toBeVisible();
  },
};

/** The three figures of a joker's page: complete, waiting for points, without effect on them. */
export const PageFigures: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <JokerFigures stats={stats("double")} />
      <JokerFigures stats={stats("mirror", { played: 2, measured: 0, points: null })} />
      <JokerFigures stats={stats("spy", { played: 9, measured: 0, points: null })} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("61 %")).toBeVisible();
    await expect(canvas.getAllByText("À venir")).toHaveLength(2);
    await expect(canvas.getByText("Sans effet sur les points")).toBeVisible();
  },
};
