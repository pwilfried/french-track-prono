import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { DisciplineFamily } from "@/domain/discipline";
import { teamBuild, type BuildRules } from "@/domain/manager-build";
import { MANAGER_FAMILIES, type ManagerSex } from "@/domain/manager-rules";

import { TeamBuildCard } from "./team-build-card";

const rules: BuildRules = {
  minTeamSize: 12,
  quotas: MANAGER_FAMILIES.map((family) => ({ family, min: 3, minPerSex: 1, maxPerSex: 4 })),
};
const a = (family: DisciplineFamily, sex: ManagerSex) => ({ family, sex });

const meta = {
  title: "Manager/TeamBuildCard",
  component: TeamBuildCard,
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-game-page p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TeamBuildCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing recruited yet: every family to complete, the credits shared out. */
export const Empty: Story = {
  args: { build: teamBuild(rules, [], 120), left: 120 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("0/12")).toBeVisible();
    await expect(canvas.getByText(/Reste 120 crédits, soit 10 par athlète manquant/)).toBeVisible();
  },
};

/** Some families done, a middle-distance man missing. */
export const InProgress: Story = {
  args: {
    build: teamBuild(
      rules,
      [
        a("sprint", "F"),
        a("hurdles", "M"),
        a("sprint", "F"),
        a("middle", "F"),
        a("long", "F"),
        a("middle", "F"),
        a("throws", "M"),
      ],
      58,
    ),
    left: 58,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("7/12")).toBeVisible();
    await expect(
      canvas.getByText(
        /À compléter : Demi-fond\/fond, 1 H manquant, Sauts, 3 manquants dont 1 F et 1 H/,
      ),
    ).toBeVisible();
    // Each family gives its minimum by sex next to its total (#1168).
    await expect(
      canvas.getByLabelText("Sprint 3 sur 3, femmes 2 sur 1, hommes 1 sur 1, complète"),
    ).toBeVisible();
    await expect(canvas.getByText(/soit 11 par athlète manquant/)).toBeVisible();
  },
};

/** A full team: every family ticked. */
export const Complete: Story = {
  args: {
    build: teamBuild(
      rules,
      MANAGER_FAMILIES.flatMap((family) => {
        const f: DisciplineFamily =
          family === "distance" ? "middle" : family === "jumps" ? "vertical_jumps" : family;
        return [a(f, "F"), a(f, "M"), a(f, "F")];
      }),
      4,
    ),
    left: 4,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("12/12")).toBeVisible();
    await expect(canvas.getByText(/Ton équipe est complète/)).toBeVisible();
  },
};

const bid = (family: DisciplineFamily, sex: ManagerSex) => ({ family, sex, pending: true });

/** Bids running count in the team, marked apart from the athletes won. */
export const WithBids: Story = {
  args: {
    build: teamBuild(rules, [a("sprint", "F"), bid("sprint", "M"), bid("middle", "F")], 70),
    left: 70,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("3/12")).toBeVisible();
    await expect(canvas.getByText("dont 2 enchères en cours")).toBeVisible();
  },
};

/** The bids and the athletes together go over the budget. */
export const OverBudget: Story = {
  args: {
    build: teamBuild(rules, [a("sprint", "F"), bid("sprint", "M")], 0, { spent: 120, budget: 100 }),
    left: 0,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toBeVisible();
  },
};

/** A family full in number but not in sexes: three women in sprint, the man still missing (#1168). */
export const CountWithoutSexes: Story = {
  args: {
    build: teamBuild(rules, [a("sprint", "F"), a("sprint", "F"), a("hurdles", "F")], 90),
    left: 90,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByLabelText("Sprint 3 sur 3, femmes 3 sur 1, hommes 0 sur 1, 1 H manquant"),
    ).toBeVisible();
  },
};

/** Long text at 320 px: stricter rules, two of each sex in six per family. */
export const LongText: Story = {
  decorators: [
    (Story) => (
      <div className="w-[320px] bg-background p-2">
        <Story />
      </div>
    ),
  ],
  args: {
    build: teamBuild(
      {
        minTeamSize: 24,
        quotas: MANAGER_FAMILIES.map((family) => ({ family, min: 6, minPerSex: 2, maxPerSex: 5 })),
      },
      [a("middle", "F"), a("long", "F"), a("middle", "M"), bid("middle", "F")],
      1234,
    ),
    left: 1234,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("4/24")).toBeVisible();
    await expect(
      canvas.getByLabelText(
        /^Demi-fond\/fond 4 sur 6, femmes 3 sur 2, hommes 1 sur 2, 2 manquants dont 1 H$/,
      ),
    ).toBeVisible();
    // Nothing overflows the card.
    const card = canvasElement.querySelector("section")!;
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  },
};
