import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { NationalTeamMate } from "./national-team-mate";
import { ATHLETES } from "./story-team";

const meta = {
  title: "Ma sélection/NationalTeamMate",
  component: NationalTeamMate,
  args: {
    pseudo: "Agile Puma",
    outfit: DEFAULT_OUTFIT,
    common: ATHLETES.slice(0, 9),
    theirs: ATHLETES.slice(9, 15),
    mine: ATHLETES.slice(15, 21),
  },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NationalTeamMate>;

export default meta;
type Story = StoryObj<typeof meta>;

const teamSize = (canvas: ReturnType<typeof within>) =>
  within(canvas.getByRole("region", { name: "Sa sélection" })).getAllByRole("listitem").length;

export const Compared: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "9 en commun" })).toBeVisible();
    await expect(canvas.getByText("6 choix vous séparent.")).toBeVisible();
    await expect(teamSize(canvas)).toBe(15);
    const theirs = within(canvas.getByRole("region", { name: "Ses 6 autres" }));
    await expect(theirs.getAllByRole("listitem")).toHaveLength(6);
    await expect(canvas.getByRole("region", { name: "Tes 6 autres" })).toBeVisible();
  },
};

export const SameTeam: Story = {
  args: { common: ATHLETES.slice(0, 15), theirs: [], mine: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Vous avez fait exactement les mêmes choix.")).toBeVisible();
    await expect(canvas.queryByRole("region", { name: /autre/ })).toBeNull();
  },
};

/** Nothing shared: the lists are whole teams, not « the others ». */
export const NothingInCommon: Story = {
  args: { common: [], theirs: ATHLETES.slice(0, 2), mine: ATHLETES.slice(2, 5) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Rien en commun" })).toBeVisible();
    await expect(canvas.getByText("3 choix vous séparent.")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Ses athlètes" })).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Tes athlètes" })).toBeVisible();
  },
};

/** The reader did not play. */
export const WithoutMine: Story = {
  args: { common: [], theirs: ATHLETES.slice(0, 15), mine: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "15 athlètes" })).toBeVisible();
    await expect(canvas.queryByText(/commun|sépare/)).toBeNull();
  },
};

export const LongText: Story = {
  args: {
    theirs: [{ ...ATHLETES[0]!, name: "Marie-Emmanuelle Vandenbroucke-Delacroix" }],
    mine: [{ ...ATHLETES[1]!, name: "Un-Nom-Vraiment-Interminable-Du-Stade", disciplines: [] }],
  },
  decorators: [
    (Story) => (
      <div className="flex w-[288px] flex-col gap-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("1 choix vous sépare.")).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
