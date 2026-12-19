import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { GameRail } from "./game-rail";

const meta = {
  title: "MyPredictions/GameRail",
  component: GameRail,
  args: { selected: "competitions", toDo: 3 },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GameRail>;

export default meta;
type Story = StoryObj<typeof meta>;

/** On « Compétitions »: three finals to predict in a red dot on « Mes pronos ». */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const current = canvas.getByRole("link", { current: "page" });
    await expect(current).toHaveTextContent("Compétitions");
    const mine = canvas.getByRole("link", { name: /Mes pronos/ });
    await expect(mine).toHaveAttribute("href", "/mes-pronos");
    await expect(mine).toHaveAccessibleName(/3 finales à pronostiquer dans les 24 h/);
    await expect(mine.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

/** On « Mes pronos », on the night of the game direction (#1445). */
export const Mine: Story = {
  args: { selected: "mine", toDo: 1, game: true },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-night p-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const current = within(canvasElement).getByRole("link", { current: "page" });
    await expect(current).toHaveAccessibleName(/Mes pronos.*1 finale à pronostiquer/);
  },
};

/** On « Athlètes » (#1345): the third view, every link 44 px high on 390 px. */
export const Athletes: Story = {
  args: { selected: "athletes", toDo: 2, game: true },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-page p-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const current = canvas.getByRole("link", { current: "page" });
    await expect(current).toHaveTextContent("Athlètes");
    await expect(current).toHaveAttribute("href", "/athletes");
    for (const link of canvas.getAllByRole("link")) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** Empty: nothing to do, no dot. */
export const NothingToDo: Story = {
  args: { toDo: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText("0")).not.toBeInTheDocument();
  },
};

/** Error: the finals to do could not be read, no dot either. */
export const Unknown: Story = {
  args: { toDo: null },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "Mes pronos" }),
    ).toBeInTheDocument();
  },
};

/** Long count: the dot stays round and on one line. */
export const LongCount: Story = { args: { toDo: 128 } };
