import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { SuggestionForm } from "./suggestion-form";

const text = messages.suggestions;

const meta = {
  title: "Suggestions/SuggestionForm",
  component: SuggestionForm,
  args: {
    send: async () => ({ sent: true }),
    initialPage: "/epreuves/100m-f",
    mineCount: 2,
    limitReached: false,
  },
} satisfies Meta<typeof SuggestionForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty: « Idée » chosen, the page filled in, the counter at 0. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("radio", { name: text.kind.idea })).toBeChecked();
    await expect(canvas.getByText(text.pageNames.event)).toBeVisible();
    await expect(canvas.getByPlaceholderText(text.placeholder.idea)).toBeVisible();
    await expect(canvas.getByText("0 / 1 000")).toBeInTheDocument();
    await expect(canvas.getByText(text.noPersonalData)).toBeVisible();
  },
};

/** Each kind has its band and its example. */
export const EveryKind: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const kind of ["idea", "bug", "other"] as const) {
      await userEvent.click(canvas.getByRole("radio", { name: text.kind[kind] }));
      await expect(canvas.getByPlaceholderText(text.placeholder[kind])).toBeVisible();
    }
  },
};

/** The page opens on « Changer »: the address can be edited. */
export const ChangePage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.pageChange }));
    await expect(canvas.getByLabelText(text.page)).toHaveValue("/epreuves/100m-f");
  },
};

/** Under 10 characters: said under the form, nothing sent. */
export const TooShort: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(text.message), "court");
    await userEvent.click(canvas.getByRole("button", { name: text.send }));
    await expect(canvas.getByRole("alert")).toHaveTextContent(text.tooShort);
    await expect(canvas.getByLabelText(text.message)).toHaveValue("court");
  },
};

/** Sent: « Merci, c'est parti ! » in place of the form, and a fresh form for another idea. */
export const Sent: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: text.kind.bug }));
    await userEvent.type(canvas.getByLabelText(text.message), "Le bouton ne répond pas");
    await expect(canvas.getByText("23 / 1 000")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: text.send }));
    await expect(await canvas.findByRole("heading", { name: text.thanks.title })).toBeVisible();
    await expect(canvas.getByLabelText(text.list.step(text.status.received))).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: text.thanks.see })).toHaveAttribute(
      "href",
      "/profil/suggestions",
    );
    await userEvent.click(canvas.getByRole("button", { name: text.thanks.another }));
    await expect(canvas.getByLabelText(text.message)).toHaveValue("");
  },
};

/** Five sent today: the limit is announced in place of the form. */
export const LimitReached: Story = {
  args: { limitReached: true, mineCount: 5 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.limit.text)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.limit.see })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: text.send })).toBeNull();
  },
};

/** An error from the server: the message stays, as typed. */
export const ErrorKeepsTheMessage: Story = {
  args: {
    initialState: {
      error: "SUGGESTIONS_UNAVAILABLE",
      values: { kind: "other", text: "Un message gardé après l'erreur", page: "/ligues" },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      messages.errors.SUGGESTIONS_UNAVAILABLE,
    );
    await expect(canvas.getByRole("radio", { name: text.kind.other })).toBeChecked();
    await expect(canvas.getByLabelText(text.message)).toHaveValue(
      "Un message gardé après l'erreur",
    );
  },
};

/** A long page address and many suggestions sent: nothing overflows at 320 px. */
export const LongText: Story = {
  args: {
    initialPage: "/ligues/les-lievres-du-mercredi-soir/epreuves/3000m-steeple-f?vue=classement",
    mineCount: 128,
  },
};

/** The network cuts the sending (#2959): the form stays, with the message and why. */
export const ConnectionLost: Story = {
  args: {
    send: async () => {
      throw new TypeError("Failed to fetch");
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(text.message), "Un message écrit dans le métro");
    await userEvent.click(canvas.getByRole("button", { name: text.send }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      messages.errors.CONNECTION_LOST,
    );
    await expect(canvas.getByLabelText(text.message)).toHaveValue("Un message écrit dans le métro");
  },
};
