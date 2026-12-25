import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useRef, useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import type { JokerCut } from "@/domain/joker-cut";

import { JokerCutPanel } from "./joker-cut";

const WAITING: JokerCut = {
  id: "cut-1",
  joker: "double",
  reason: "bug",
  seconds: 10,
  done: false,
  cards: 127,
};

const meta = {
  title: "Admin/JokerCut",
  component: JokerCutPanel,
  args: {
    name: "Double",
    leagues: 214,
    cut: null,
    onCut: fn(async () => ({})),
    onCancel: fn(async () => ({})),
    onFinish: fn(async () => ({ done: true })),
    onRestore: fn(async () => ({})),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JokerCutPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing leaves without a reason. */
export const NeedsAReason: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: "Choisis un motif pour couper" }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Trop fort" }));
    await userEvent.click(canvas.getByRole("button", { name: "Couper Double partout" }));
    await expect(args.onCut).toHaveBeenCalledWith("too_strong");
  },
};

/** The seconds to change one's mind: what will happen, and the way out. */
export const Waiting: Story = {
  args: { cut: WAITING },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Coupure dans quelques secondes, dans 214 ligues.",
    );
    await expect(canvas.getByRole("status")).toHaveTextContent("127 cartes");
    await userEvent.click(canvas.getByRole("button", { name: "Annuler la coupure" }));
    await expect(args.onCancel).toHaveBeenCalledWith("cut-1");
    await expect(args.onFinish).not.toHaveBeenCalled();
  },
};

/** Cancelled: said in the same place. */
export const Cancelled: Story = {
  render: function Render(args) {
    const [cut, setCut] = useState<JokerCut | null>(WAITING);
    return (
      <JokerCutPanel
        {...args}
        cut={cut}
        onCancel={async () => {
          setCut(null);
          return {};
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Annuler la coupure" }));
    await expect(
      await canvas.findByText("Coupure annulée : Double reste dans ses ligues."),
    ).toBeVisible();
    await expect(canvas.getByRole("group", { name: "Motif" })).toBeVisible();
  },
};

/** The seconds are over: the page asks for the stop, again if the database is not there yet. */
export const Finishes: Story = {
  render: function Render(args) {
    const [cut, setCut] = useState<JokerCut>({ ...WAITING, seconds: 0 });
    const asked = useRef(0);
    return (
      <JokerCutPanel
        {...args}
        cut={cut}
        onFinish={async () => {
          // Too early the first time.
          const done = asked.current > 0;
          asked.current += 1;
          if (done) setCut({ ...WAITING, seconds: 0, done: true });
          return { done };
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(
      () =>
        expect(canvas.getByRole("status")).toHaveTextContent(
          "Double coupé partout. 127 cartes rendues, annonce publiée.",
        ),
      { timeout: 4000 },
    );
  },
};

/** In force: why, and the way back. */
export const Stopped: Story = {
  args: { cut: { ...WAITING, seconds: 0, done: true, cards: 1 } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("1 carte rendue");
    await expect(canvas.getByRole("status")).toHaveTextContent("Motif : Bug dans le calcul.");
    await userEvent.click(
      canvas.getByRole("button", { name: "Le remettre dans toutes les ligues" }),
    );
    await expect(args.onRestore).toHaveBeenCalled();
    await expect(args.onFinish).not.toHaveBeenCalled();
  },
};

/** Too late to cancel: said where the admin is. */
export const TooLate: Story = {
  args: { cut: WAITING, onCancel: fn(async () => ({ error: "JOKER_CUT_TOO_LATE" as const })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Annuler la coupure" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/^Trop tard/);
  },
};

/** A long name, no card down, at 320 px. */
export const LongName: Story = {
  args: {
    name: "Transfert express",
    leagues: 0,
    cut: { ...WAITING, seconds: 0, done: true, cards: 0, reason: "other" },
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
};
