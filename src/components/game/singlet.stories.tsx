import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { Singlet } from "./singlet";

const meta = {
  title: "Game/Singlet",
  component: Singlet,
  args: { country: "FRA", bib: "112" },
  decorators: [
    (Story) => (
      <div className="flex flex-wrap items-end gap-3 bg-game-night p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Singlet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A French athlete: blue with a white and red band, the bib on the chest. */
export const France: Story = {
  play: async ({ canvasElement }) => {
    const singlet = canvasElement.querySelector('[data-country="FRA"]');
    await expect(singlet).toHaveAttribute("data-pattern", "band");
    await expect(within(canvasElement).getByText("112")).toBeInTheDocument();
  },
};

/** The four layouts: band, sash, side panels; the code goes before the name. */
export const Countries: Story = {
  render: () => (
    <>
      {[
        ["FRA", "112"],
        ["JAM", "7"],
        ["NGR", "190"],
        ["KEN", "531"],
        ["BRA", "25"],
        ["GBR", "63"],
      ].map(([country, bib]) => (
        <span key={country} className="flex flex-col items-center gap-1">
          <Singlet country={country} bib={bib} size={52} />
          <span className="font-game text-[15px] font-extrabold uppercase">{country}</span>
        </span>
      ))}
    </>
  ),
};

/** No bib yet: the patch stays blank. */
export const Empty: Story = { args: { bib: null } };

export const Loading: Story = {
  args: { loading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "Chargement du débardeur…" })).toBeInTheDocument();
  },
};

/** An unknown country code: the neutral singlet, never another country's. */
export const Error: Story = {
  args: { country: "XYZ", bib: "9" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-country="XYZ"]')).toHaveAttribute(
      "data-pattern",
      "plain",
    );
  },
};

/** A long bib number is squeezed to fit the patch, at the small size of the bench. */
export const LongText: Story = { args: { country: "USA", bib: "10482", size: 32 } };
