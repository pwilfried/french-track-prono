import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import type { DisciplineFamily } from "@/domain/discipline";
import { teamBuild, type BuildRules } from "@/domain/manager-build";
import { MANAGER_FAMILIES, type ManagerSex } from "@/domain/manager-rules";

import { BidsRecap, BidsRecapBar } from "./bids-recap";

const rules: BuildRules = {
  minTeamSize: 12,
  quotas: MANAGER_FAMILIES.map((family) => ({ family, min: 3, minPerSex: 1, maxPerSex: 4 })),
};
const won = (family: DisciplineFamily, sex: ManagerSex) => ({ family, sex });
const bid = (family: DisciplineFamily, sex: ManagerSex) => ({ family, sex, pending: true });

const meta = {
  title: "Manager/BidsRecap",
  component: BidsRecap,
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BidsRecap>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No bid yet: every family at zero and a line to start. */
export const NoBid: Story = {
  args: { build: teamBuild(rules, [], 100), engaged: 0, budget: 100 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Aucune enchère pour l'instant/)).toBeVisible();
    await expect(canvas.getByText("Budget engagé : 0 / 100 cr.")).toBeVisible();
  },
};

/** Sprint reaches its minimum with a won athlete and two bids. */
export const FamilyComplete: Story = {
  args: {
    build: teamBuild(
      rules,
      [won("sprint", "F"), bid("sprint", "M"), bid("hurdles", "F"), bid("throws", "M")],
      60,
    ),
    engaged: 40,
    budget: 100,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByLabelText(
        "Sprint 3 sur 3, femmes 2 sur 1, hommes 1 sur 1, complète, 1 gagné, 2 enchères",
      ),
    ).toBeVisible();
    await expect(canvas.getByText("3/3")).toBeVisible();
  },
};

/** Athletes won, no bid running: the « no bid yet » line stays away. */
export const WonNoBid: Story = {
  args: {
    build: teamBuild(rules, [won("sprint", "F"), won("sprint", "M"), won("throws", "M")], 60),
    engaged: 0,
    budget: 100,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText(/Aucune enchère pour l'instant/)).toBeNull();
  },
};

/** The count is reached but one sex is missing: the card says so. */
export const SexMissing: Story = {
  args: {
    build: teamBuild(
      rules,
      [won("horizontal_jumps", "M"), won("horizontal_jumps", "M"), won("horizontal_jumps", "M")],
      60,
    ),
    engaged: 0,
    budget: 100,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("1 F manquant")).toBeVisible();
    await expect(
      canvas.getByLabelText(/^Sauts 3 sur 3, femmes 0 sur 1, hommes 3 sur 1, 1 F manquant/),
    ).toBeVisible();
  },
};

/** The athletes and the bids together exceed the budget. */
export const OverBudget: Story = {
  args: {
    build: teamBuild(rules, [won("sprint", "F"), bid("sprint", "M")], 0),
    engaged: 120,
    budget: 100,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent(/Budget dépassé/);
  },
};

/** The compact bar kept on top of the catalogue (#1168): what is missing and the budget engaged. */
export const Bar: Story = {
  render: (args) => (
    <div className="h-[600px] overflow-y-auto">
      {/* The site header the bar sticks under (4rem): without it, the sticky offset shifts the bar. */}
      <div className="h-16" />
      <BidsRecapBar {...args} />
      <div data-testid="filters" className="h-[1200px]" />
    </div>
  ),
  args: {
    build: teamBuild(rules, [won("sprint", "F"), won("sprint", "M"), bid("hurdles", "M")], 60),
    engaged: 40,
    budget: 100,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Mes enchères, 3 familles à compléter")).toBeVisible();
    await expect(canvas.getByText("40 / 100 cr.")).toBeVisible();
    await expect(canvas.getByText("Mes enchères par famille")).not.toBeVisible();
    // Touching the bar opens the recap in the flow: the filters move down, never under it (#1277).
    await userEvent.click(canvas.getByText("Mes enchères, 3 familles à compléter"));
    await expect(canvas.getByText("Mes enchères par famille")).toBeVisible();
    await expect(canvas.getByText("Sprint")).toBeVisible();
    const recap = canvasElement.querySelector("details")!.getBoundingClientRect();
    const filters = canvas.getByTestId("filters").getBoundingClientRect();
    await expect(filters.top).toBeGreaterThanOrEqual(recap.bottom);
  },
};

/** Every family complete: the bar says so. */
export const BarComplete: Story = {
  render: (args) => <BidsRecapBar {...args} />,
  args: {
    build: teamBuild(
      rules,
      MANAGER_FAMILIES.flatMap((family) => {
        const f: DisciplineFamily =
          family === "distance" ? "middle" : family === "jumps" ? "vertical_jumps" : family;
        return [won(f, "F"), won(f, "M"), bid(f, "F")];
      }),
      10,
    ),
    engaged: 90,
    budget: 100,
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("Mes enchères, Toutes les familles sont complètes"),
    ).toBeVisible();
  },
};
