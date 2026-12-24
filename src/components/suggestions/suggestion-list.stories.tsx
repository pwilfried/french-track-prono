import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { MySuggestion } from "@/application/suggestions";
import { SUGGESTION_STATUSES } from "@/domain/suggestion";

import { SuggestionList } from "./suggestion-list";

const text = messages.suggestions;

const suggestion = (status: MySuggestion["status"], i: number): MySuggestion => ({
  id: `s${i}`,
  kind: (["idea", "bug", "other"] as const)[i % 3]!,
  text: "Pouvoir voir les pronos de ma ligue juste après le verrouillage.",
  page: "/ligues",
  status,
  reply: status === "done" ? "C'est en ligne depuis ce soir, merci !" : null,
  createdAt: new Date(Date.UTC(2026, 11, 6 - i, 18)),
});

const meta = {
  title: "Suggestions/SuggestionList",
  component: SuggestionList,
  args: {
    suggestions: SUGGESTION_STATUSES.map(suggestion),
    remainingToday: 4,
  },
} satisfies Meta<typeof SuggestionList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One suggestion per status: a track with its text step, « Pas pour l'instant » as text. */
export const EveryStatus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.list.summary(5, 4))).toBeInTheDocument();
    for (const status of SUGGESTION_STATUSES.filter((s) => s !== "declined")) {
      await expect(canvas.getByLabelText(text.list.step(text.status[status]))).toBeInTheDocument();
    }
    await expect(canvas.getByText(text.status.declined)).toBeVisible();
    await expect(canvas.queryAllByTestId("baton")).toHaveLength(4);
    await expect(canvas.getByText(text.list.reply)).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: text.list.propose })).toHaveAttribute(
      "href",
      "/profil/idee",
    );
  },
};

/** Nothing sent yet: a message and « Proposer une idée ». */
export const Empty: Story = {
  args: { suggestions: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.list.empty)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.list.propose })).toBeVisible();
  },
};

/** Five sent today: no more today. */
export const LimitReached: Story = {
  args: { remainingToday: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.list.summary(5, 0))).toBeInTheDocument();
  },
};

/** They could not be read. */
export const Unavailable: Story = {
  args: { suggestions: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent(text.list.unavailable);
  },
};

/** A text of 1 000 characters with line breaks and a long reply: nothing overflows at 320 px. */
export const LongText: Story = {
  args: {
    suggestions: [
      {
        ...suggestion("done", 0),
        text: `${"Une très longue idée ".repeat(20)}\n\nhttps://exemple.test/un-lien-qui-reste-du-texte-brut-sans-etre-cliquable\n${"fin ".repeat(100)}`.slice(
          0,
          1000,
        ),
        reply: "r".repeat(280),
      },
    ],
  },
};

/** Twelve suggestions: ten cards (not the track steps, which are in an `ol`), then « Voir plus ». */
export const SeeMore: Story = {
  args: { suggestions: Array.from({ length: 12 }, (_, i) => suggestion("received", i)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelectorAll("ul > li")).toHaveLength(10);
    await userEvent.click(canvas.getByRole("button", { name: text.list.more }));
    await expect(canvasElement.querySelectorAll("ul > li")).toHaveLength(12);
    await expect(canvas.queryByRole("button", { name: text.list.more })).toBeNull();
  },
};
