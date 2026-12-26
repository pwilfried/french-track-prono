import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { PlayerSearch } from "./player-search";

const meta = {
  title: "Admin/PlayerSearch",
  component: PlayerSearch,
  args: {
    query: "",
    filter: "all",
    counts: { all: 1240, reported: 3, blocked: 1, fresh: 38, idle: 164, no_prediction: 71 },
    busy: false,
    shown: "Tous, du plus récent au plus ancien",
    onQuery: fn(),
    onSubmit: fn(),
    onFilter: fn(),
  },
  render: function Render(args) {
    const [query, setQuery] = useState(args.query);
    const [filter, setFilter] = useState(args.filter);
    return (
      <PlayerSearch
        {...args}
        query={query}
        filter={filter}
        onQuery={(next) => {
          setQuery(next);
          args.onQuery(next);
        }}
        onFilter={(next) => {
          setFilter(next);
          args.onFilter(next);
        }}
      />
    );
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlayerSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three chips; the other filters are in a sheet, whose button then names the one chosen. */
export const Filters: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Tous 1240" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Filtres" }));
    await userEvent.click(canvas.getByRole("button", { name: "Sans prono 71" }));
    await expect(args.onFilter).toHaveBeenCalledWith("no_prediction");
    await expect(canvas.getByRole("button", { name: "Filtres : Sans prono" })).toBeInTheDocument();
  },
};

/** An « @ » makes it a search by e-mail, sent once, on submit; the filters go away. */
export const ByEmail: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("searchbox"), "lola@example.test");
    await expect(canvas.getByText(/notée dans l'Historique/)).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /^Tous/ })).not.toBeInTheDocument();
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Chercher cet e-mail" }));
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
  },
};

export const Searching: Story = {
  args: { query: "lola@example.test", busy: true, shown: null },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "Recherche en cours…" }),
    ).toBeDisabled();
  },
};

export const LongText: Story = {
  args: {
    query: "un pseudo vraiment très long pour un champ si étroit",
    shown: "Tous, pseudo avec « un pseudo vraiment très long pour un champ si étroit »",
  },
};
