import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { StepCard } from "./step-card";

const meta = {
  title: "Admin/StepCard",
  component: StepCard,
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StepCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A step done: green edge, its status ticked. */
export const Done: Story = {
  args: {
    id: "depart",
    number: 1,
    title: "Liste de départ",
    step: "done",
    status: "✓ 8 athlètes",
    children: <a href="#depart">Modifier la liste</a>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Liste de départ" })).toBeVisible();
    await expect(canvas.getByText("✓ 8 athlètes")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Modifier la liste" })).toBeVisible();
  },
};

/** A step missing, done on the spot: the card opens and closes. */
export const Missing: Story = {
  args: {
    id: "cotes",
    number: 2,
    title: "Cotes",
    step: "missing",
    status: "! 0 sur 8",
    foldable: true,
    open: true,
    children: (
      <p className="text-sm">
        Cotes suggérées à partir des meilleures perfs de la saison. Tu gardes le dernier mot.
      </p>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = canvas.getByText(/Tu gardes le dernier mot/);
    await expect(text).toBeVisible();
    await userEvent.click(canvas.getByRole("heading", { name: "Cotes" }));
    await expect(text).not.toBeVisible();
  },
};

/** A step not reached yet: greyed, nothing to open. */
export const Later: Story = {
  args: { id: "resultat", number: 4, title: "Résultat", step: "later", status: "Au verrou" },
};

/** Nothing inside: the card is only its head line, even when foldable. */
export const Empty: Story = {
  args: {
    id: "frenchtrack",
    number: 3,
    title: "Prono FrenchTrack",
    step: "none",
    status: "Pas posé",
    foldable: true,
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("details")).toBeNull();
  },
};

/** A long title wraps at 320 px; the status stays on one line. */
export const LongText: Story = {
  args: {
    id: "long",
    number: 3,
    title: "Prono FrenchTrack de la finale du 3 000 m steeple hommes, deuxième course",
    step: "missing",
    status: "! À poser",
    foldable: true,
    children: <p className="text-sm">Choisis les trois athlètes du podium de FrenchTrack.</p>,
  },
};
