import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { DuplicateSide } from "@/application/edit-athlete";

import { MergeAthletes } from "./merge-athletes";

const text = messages.adminAthletes.duplicate;
const merge = fn(async () => {});

const file = (athleteId: string, side: Partial<DuplicateSide>): DuplicateSide => ({
  athleteId,
  slug: athleteId,
  name: "Inès Moreau",
  countryCode: "FRA",
  discipline: "200 m",
  fromWikidata: true,
  entries: 3,
  predictions: 12,
  ...side,
});

const meta = {
  title: "Admin/MergeAthletes",
  component: MergeAthletes,
  args: {
    keep: file("fra", {}),
    drop: file("bel", {
      countryCode: "BEL",
      discipline: "800 m",
      fromWikidata: false,
      entries: 0,
      predictions: 0,
    }),
    fields: { slug: "bel" },
    action: merge,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    merge.mockClear();
  },
} satisfies Meta<typeof MergeAthletes>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openSheet(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: text.merge }));
  return within(canvas.getByRole("dialog", { name: text.confirm.title }));
}

/** Two namesakes: the first tap merges nothing, the sheet says what sets them apart. */
export const TwoPeople: Story = {
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(merge).not.toHaveBeenCalled();
    await expect(sheet.getByText("Pays différents : FRA et BEL.")).toBeVisible();
    await expect(sheet.getByText("Disciplines différentes : 200 m et 800 m.")).toBeVisible();
    await userEvent.click(sheet.getByRole("button", { name: "Fusionner" }));
    await waitFor(() => expect(merge).toHaveBeenCalledOnce());
    const [data] = merge.mock.calls[0] as unknown as [FormData];
    await expect(Object.fromEntries(data)).toEqual({
      athleteId: "bel",
      intoId: "fra",
      slug: "bel",
    });
    await waitFor(() => expect(within(canvasElement).queryByRole("dialog")).toBeNull());
  },
};

/** « Annuler » closes the sheet and merges nothing. */
export const Cancelled: Story = {
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await userEvent.click(sheet.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(within(canvasElement).queryByRole("dialog")).toBeNull());
    await expect(merge).not.toHaveBeenCalled();
  },
};

/** The same person twice: nothing to warn about. A long name wraps. */
export const SamePersonLongName: Story = {
  args: {
    keep: file("a", { name: "Marie-Antoinette-Joséphine de La Rochefoucauld-Montmorency" }),
    drop: file("b", { name: "Marie-Antoinette-Josephine de La Rochefoucauld-Montmorency" }),
  },
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(sheet.queryByText(text.confirm.check)).toBeNull();
  },
};
