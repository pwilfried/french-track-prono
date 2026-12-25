import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { TrackCountdown } from "./track-countdown";

const NOW = new Date("2026-07-17T18:00:00Z");
const inSeconds = (seconds: number) => new Date(NOW.getTime() + seconds * 1000).toISOString();

const meta = {
  title: "Countdown/TrackCountdown",
  component: TrackCountdown,
  args: {
    now: NOW,
    lockAt: inSeconds(12 * 86_400 + 4 * 3_600 + 37 * 60),
    line: "Javelot femmes, mercredi 29 juillet à 20:30",
  },
  decorators: [
    (Story) => (
      <div className="bg-game-page px-4 py-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TrackCountdown>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Days ahead: days, hours and minutes, the event read once by screen readers. */
export const DaysAhead: Story = {
  play: async ({ canvasElement }) => {
    const region = within(canvasElement).getByTestId("track-countdown");
    await expect(region).toHaveTextContent("À jouer dans");
    await expect(region).toHaveTextContent("Fermeture des pronos : Javelot femmes");
    await expect(region).toHaveTextContent(/12\s*jours\s*04\s*heures\s*37\s*minutes/);
  },
};

/** The last hour: minutes and seconds. */
export const LastHour: Story = {
  args: { lockAt: inSeconds(48 * 60 + 12), line: "Javelot femmes, ce soir à 18:48" },
  play: async ({ canvasElement }) => {
    const region = within(canvasElement).getByTestId("track-countdown");
    await expect(region).toHaveTextContent(/48\s*minutes\s*12\s*secondes/);
    await expect(region).not.toHaveTextContent("jours");
  },
};

/** Every open event predicted: it runs to the next lock. */
export const AllPosed: Story = {
  args: { allPosed: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("track-countdown")).toHaveTextContent(
      "Prochaine fermeture dans",
    );
  },
};

/** A long event name wraps on a narrow screen. */
export const LongText: Story = {
  args: {
    line: "Relais 4 × 400 m mixte, finale de la Coupe d'Europe, mercredi 29 juillet à 20:30",
  },
};
