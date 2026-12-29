import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { LostAthlete } from "./lost-athlete";

const meta = {
  title: "Admin/LostAthlete",
  component: LostAthlete,
  args: {
    name: "Inès Moreau",
    lost: {
      countryCode: "BEL",
      gender: "F",
      birthDate: "2001-02-03",
      managerPrice: 7,
      wikidataId: "Q999999991",
      worldAthleticsId: null,
      disciplines: ["800 m", "1500 m"],
      records: [
        { discipline: "800 m", kind: "pr", surface: "outdoor", mark: "1:59.10" },
        { discipline: "800 m", kind: "sb", surface: "indoor", mark: "2:01.30" },
      ],
    },
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LostAthlete>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Folded, then everything needed to create the athlete again. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Voir la fiche supprimée"));
    await expect(canvas.getByText("03/02/2001")).toBeVisible();
    await expect(canvas.getByText("800 m, 1500 m")).toBeVisible();
    await expect(
      canvas.getByText("PB au 800 m : 1:59.10, SB au 800 m en salle : 2:01.30"),
    ).toBeVisible();
    await expect(canvas.queryByText("World Athletics")).toBeNull();
  },
};

/** A bare file: only what it had. */
export const Bare: Story = {
  args: {
    lost: {
      countryCode: "BEL",
      gender: "F",
      birthDate: null,
      managerPrice: null,
      wikidataId: null,
      worldAthleticsId: null,
      disciplines: [],
      records: [],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Voir la fiche supprimée"));
    await expect(canvas.getByText("BEL")).toBeVisible();
    await expect(canvas.queryByText("Records")).toBeNull();
  },
};
