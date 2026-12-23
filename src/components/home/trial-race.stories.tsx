import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { DEFAULT_RULES } from "@/domain/scoring";

import { TrialRace } from "./trial-race";

/** A draw that keeps the lanes in order: Nora wins, Zoé is 2nd, Kim 3rd. */
const inOrder = () => 0.999;

const meta = {
  title: "Home/TrialRace",
  component: TrialRace,
  args: { rules: DEFAULT_RULES, playHref: "/connexion", random: inOrder },
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-game-page px-4 py-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TrialRace>;

export default meta;
type Story = StoryObj<typeof meta>;

const lane = (canvas: ReturnType<typeof within>, name: string) =>
  canvas.getByRole("button", { name: new RegExp(`^${name},`) });

/** Before the race: nothing picked, the first place asked, the prediction link secondary. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem")).toHaveLength(5);
    await expect(canvas.getByRole("status")).toHaveTextContent("Qui finit 1re ?");
    await expect(lane(canvas, "Nora")).toHaveAccessibleName("Nora, Jamaïque, choisir 1re");
    await expect(canvas.getByRole("link", { name: "Faire mon premier prono" })).toHaveAttribute(
      "href",
      "/connexion",
    );
    await expect(canvas.queryByRole("button", { name: "Donner le départ" })).toBeNull();
  },
};

/** Tap gives the next place; tap again takes it back; a full podium refuses a fourth lane. */
export const Picking: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(lane(canvas, "Kim"));
    await expect(lane(canvas, "Kim")).toHaveAccessibleName("Kim, États-Unis, choisie 1re, retirer");
    await expect(lane(canvas, "Kim")).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("status")).toHaveTextContent("Qui finit 2e ?");
    await userEvent.click(lane(canvas, "Kim"));
    await expect(lane(canvas, "Kim")).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(lane(canvas, "Zoé"));
    await userEvent.click(lane(canvas, "Awa"));
    await userEvent.click(lane(canvas, "Lena"));
    await expect(canvas.getByRole("status")).toHaveTextContent("À vos marques");
    await expect(lane(canvas, "Nora")).toHaveAccessibleName("Nora, Jamaïque, podium complet");
    await userEvent.click(lane(canvas, "Nora"));
    await expect(lane(canvas, "Nora")).toHaveAttribute("aria-pressed", "false");
    await expect(canvas.getByRole("button", { name: "Donner le départ" })).toBeEnabled();
  },
};

/** The race runs, then the perfect podium of the scale and « Refaire la course » starts over. */
export const PerfectPodium: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Nora", "Zoé", "Kim"]) await userEvent.click(lane(canvas, name));
    await userEvent.click(canvas.getByRole("button", { name: "Donner le départ" }));
    const perfect = 3 * DEFAULT_RULES.exactSlot + DEFAULT_RULES.perfectPodium;
    await expect(
      await canvas.findByText("Podium parfait", undefined, { timeout: 6000 }),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(`${perfect} pts`);
    await expect(canvas.getByRole("status")).toHaveTextContent("Il n'y a pas mieux.");
    await expect(lane(canvas, "Nora")).toHaveAccessibleName(
      new RegExp(`^Nora, 1re, \\+${DEFAULT_RULES.exactSlot}\\spts, à la bonne place$`),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Refaire la course" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Qui finit 1re ?");
    await expect(lane(canvas, "Nora")).toHaveAttribute("aria-pressed", "false");
  },
};

/** One right, one on the podium elsewhere: the points of the scale and their explanation. */
export const OneRightOneOnPodium: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Nora", "Kim", "Lena"]) await userEvent.click(lane(canvas, name));
    await userEvent.click(canvas.getByRole("button", { name: "Donner le départ" }));
    const total = DEFAULT_RULES.exactSlot + DEFAULT_RULES.wrongPlace;
    await expect(
      await canvas.findByText(`${total} pts`, undefined, { timeout: 6000 }),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "1 athlète à la bonne place, 1 sur le podium mais pas à la bonne place.",
    );
    await expect(lane(canvas, "Lena")).toHaveAccessibleName("Lena, 5e, pas sur le podium");
    await expect(canvas.getByRole("link", { name: "Faire mon premier prono" })).toBeVisible();
  },
};

/** Another scale: the points follow it. */
export const OtherScale: Story = {
  args: { rules: { ...DEFAULT_RULES, exactSlot: 5, perfectPodium: 10 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Nora", "Zoé", "Awa"]) await userEvent.click(lane(canvas, name));
    await userEvent.click(canvas.getByRole("button", { name: "Donner le départ" }));
    await expect(await canvas.findByText("10 pts", undefined, { timeout: 6000 })).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent("Le podium parfait vaut 25 points.");
  },
};
