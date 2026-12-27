import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { OutfitEditor, type OutfitEditorState } from "./outfit-editor";

const text = messages.outfit;
const saved = { ...DEFAULT_OUTFIT, number: 127 };

type Save = (state: OutfitEditorState, data: FormData) => Promise<OutfitEditorState>;

const meta = {
  title: "Profile/OutfitEditor",
  component: OutfitEditor,
  args: {
    userId: "story",
    saved,
    unlocks: { animals: ["lievre", "guepard"], laurel: false },
    save: fn<Save>(async () => ({ saved: { ...saved, animal: "guepard" as const } })),
  },
  beforeEach: () => window.sessionStorage.clear(),
  decorators: [
    (Story) => (
      <div className="flex max-w-[390px] flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OutfitEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

const athlete = (canvas: ReturnType<typeof within>, animal: string) =>
  canvas.getAllByRole("img", { name: new RegExp(`^${animal} en maillot, dossard 127`) })[0];

export const ChoosesAndSaves: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("tab", { name: text.tabs.animal }));
    await userEvent.click(canvas.getByRole("button", { name: "Guépard" }));
    await expect(athlete(canvas, "Guépard")).toBeInTheDocument();
    await expect(canvas.getByText(text.unsaved)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: text.save }));
    await waitFor(() => expect(canvas.getByText(text.saved)).toBeInTheDocument());
    await expect(args.save).toHaveBeenCalledOnce();
  },
};

/** An animal or the laurel not won yet: grey, and touching it says how to win it. */
export const Locked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("tab", { name: text.tabs.animal }));
    await userEvent.click(canvas.getByRole("button", { name: text.lockedAnimal("Ours") }));
    await expect(canvas.getByText(text.howToAnimal("Ours", "Lancers"))).toBeInTheDocument();
    await expect(athlete(canvas, "Lièvre")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("tab", { name: text.tabs.accessory }));
    await userEvent.click(canvas.getByRole("button", { name: text.lockedLaurel }));
    await expect(canvas.getByText(/au moins 4 joueurs/)).toBeInTheDocument();
  },
};

/** A choice not saved survives leaving the page, and says so. */
export const RestoredChoice: Story = {
  beforeEach: () =>
    window.sessionStorage.setItem(
      "outfit-draft:story",
      JSON.stringify({ ...saved, animal: "guepard" }),
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.restored)).toBeInTheDocument();
    await expect(athlete(canvas, "Guépard")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: text.discard }));
    await expect(athlete(canvas, "Lièvre")).toBeInTheDocument();
  },
};

export const WrongNumber: Story = {
  args: { initialTab: "number" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const number = canvas.getByRole("textbox", { name: messages.bib.numberLabel });
    await userEvent.clear(number);
    await expect(canvas.getByRole("alert")).toHaveTextContent(messages.errors.BIB_NUMBER_INVALID);
    await expect(canvas.getByRole("button", { name: text.save })).toBeDisabled();
  },
};

export const Refused: Story = {
  args: { save: fn<Save>(async () => ({ error: "OUTFIT_LOCKED" })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.random }));
    await userEvent.click(canvas.getByRole("button", { name: text.save }));
    await waitFor(() =>
      expect(canvas.getByRole("alert")).toHaveTextContent(messages.errors.OUTFIT_LOCKED),
    );
  },
};
