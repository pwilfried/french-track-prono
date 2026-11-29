import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { ExpressTransferPanel } from "./express-transfer";

const text = messages.expressTransfer;

const team = [
  {
    athleteId: "s1",
    name: "Alice Fictive",
    sex: "F" as const,
    family: "sprint" as const,
    price: 30,
  },
  { athleteId: "s2", name: "Hugo Démo", sex: "M" as const, family: "hurdles" as const, price: 20 },
  {
    athleteId: "t1",
    name: "Berthe Exemple",
    sex: "F" as const,
    family: "throws" as const,
    price: 25,
  },
];
const free = [
  { athleteId: "f1", name: "Chloé Libre", sex: "F" as const, family: "sprint" as const, price: 40 },
  {
    athleteId: "f2",
    name: "Marie-Charlotte de La Tour-Fictive-Longuenom",
    sex: "F" as const,
    family: "sprint" as const,
    price: 12,
  },
  {
    athleteId: "f3",
    name: "Zoé Trop Chère",
    sex: "F" as const,
    family: "sprint" as const,
    price: 90,
  },
  { athleteId: "f4", name: "Noa Lanceuse", sex: "F" as const, family: "throws" as const, price: 5 },
];

const meta = {
  title: "Manager/ExpressTransferPanel",
  component: ExpressTransferPanel,
  args: {
    team,
    free,
    rules: {
      budget: 100,
      minTeamSize: 3,
      quotas: [
        { family: "sprint", min: 2, minPerSex: 1, maxPerSex: 2 },
        { family: "throws", min: 1, minPerSex: 0, maxPerSex: 2 },
      ],
    },
    open: true,
    sign: fn(async () => ({})),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ExpressTransferPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Let go a sprinter, sign a free sprinter: the two blocks, the budget after, then « Signer ». A
 * free athlete over the budget is greyed; one of another family is not offered.
 */
export const Sign: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.pickOutFirst)).toBeVisible();
    await expect(canvas.getByRole("button", { name: text.sign })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "💨 Alice Fictive" }));
    const offered = within(canvas.getByRole("group", { name: text.pickIn })).getAllByRole("button");
    await expect(offered.map((b) => b.textContent)).toEqual([
      text.free("Zoé Trop Chère", 90),
      text.free("Chloé Libre", 40),
      text.free("Marie-Charlotte de La Tour-Fictive-Longuenom", 12),
    ]);
    await expect(offered[0]).toBeDisabled();
    await userEvent.click(offered[1]!);
    await expect(canvas.getByText(text.out("Alice Fictive"))).toBeVisible();
    await expect(canvas.getByText(text.outGain(30))).toBeVisible();
    await expect(canvas.getByText(text.inCost(40))).toBeVisible();
    await expect(canvas.getByText(text.after(85, 100, true))).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: text.sign }));
    await expect(args.sign).toHaveBeenCalledWith("s1", "f1");
    await expect(await canvas.findByText(text.done("Chloé Libre"))).toBeVisible();
  },
};

/** « Pas maintenant » clears the choice. */
export const NotNow: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "💨 Alice Fictive" }));
    await userEvent.click(canvas.getByRole("button", { name: text.later }));
    await expect(canvas.getByText(text.pickOutFirst)).toBeVisible();
    await expect(args.sign).not.toHaveBeenCalled();
  },
};

/** The database refuses (an athlete signed meanwhile by someone else), in dark mode. */
export const RefusedDark: Story = {
  args: { sign: fn(async () => ({ error: "ATHLETE_TAKEN" as const })) },
  decorators: [
    (Story) => (
      <div className="dark">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "💨 Alice Fictive" }));
    await userEvent.click(canvas.getByRole("button", { name: text.free("Chloé Libre", 40) }));
    await userEvent.click(canvas.getByRole("button", { name: text.sign }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(messages.errors.ATHLETE_TAKEN);
  },
};

/** A head-to-head runs: nothing to choose, the panel says when to come back. */
export const Closed: Story = {
  args: { open: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.closed)).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** No free athlete of the family: the empty state. */
export const NoneFree: Story = {
  args: { free: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "💪 Berthe Exemple" }));
    await expect(canvas.getByText(text.noneFree)).toBeVisible();
  },
};

/** The card already played this season: who came in, who left, nothing to choose. */
export const Used: Story = {
  args: { used: { inName: "Chloé Libre", outName: "Alice Fictive" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      text.used("Chloé Libre", "Alice Fictive"),
    );
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
