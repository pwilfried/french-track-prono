import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { DisciplineReview } from "@/application/disciplines";
import type { Discipline } from "@/domain/discipline";
import type { MarkRange } from "@/domain/mark-range";

import { DisciplineBoard, type DisciplineItem, type SaveRules } from "./discipline-board";

const text = messages.disciplines.rules;

const discipline = (
  name: string,
  family: Discipline["family"],
  unit: Discipline["unit"],
  tolerance: number,
  chronoMargin: number,
  markRange: MarkRange,
  review: Partial<DisciplineReview> = {},
): DisciplineItem => ({
  name,
  family,
  unit,
  lowerIsBetter: unit === "time",
  tolerance,
  chronoMargin,
  markRange,
  review: {
    events: 4,
    used: true,
    suggested: null,
    outThisMonth: { below: 0, above: 0 },
    ...review,
  },
});

const DISCIPLINES = [
  discipline("100 m", "sprint", "time", 0.05, 0.1, { min: 9, max: 14 }),
  discipline("200 m", "sprint", "time", 0.08, 0.1, { min: 18.5, max: 28 }),
  discipline(
    "400 m haies",
    "hurdles",
    "time",
    0.2,
    0.1,
    { min: 45.9, max: 56 },
    {
      events: 31,
      suggested: { range: { min: 43.5, max: 65 }, count: 1280 },
      outThisMonth: { below: 0, above: 6 },
    },
  ),
  discipline("Saut en longueur", "horizontal_jumps", "distance", 0.05, 0.05, { min: 5, max: 9.5 }),
  discipline(
    "Décathlon",
    "combined",
    "points",
    50,
    50,
    { min: 6000, max: 9400 },
    {
      events: 0,
      used: false,
    },
  ),
];

const meta = {
  title: "Back-office/Disciplines",
  component: DisciplineBoard,
  args: {
    disciplines: DISCIPLINES,
    next: "Meeting de Rivemont",
    save: fn<SaveRules>(async () => ({ undoId: "line-1" })),
    undo: fn(async () => ({ outcome: "undone" as const })),
    remove: fn(async () => ({})),
  },
  // As the page does: a save changes the list, « Annuler » puts it back.
  render: function Board(args) {
    const [list, setList] = useState(args.disciplines);
    return (
      <div className="max-w-md p-4">
        <DisciplineBoard
          {...args}
          disciplines={list}
          save={async (change) => {
            const result = await args.save(change);
            if ("undoId" in result) {
              const family = list.find((d) => d.name === change.name)?.family;
              setList(
                list.map((d) =>
                  d.name === change.name || (change.wholeFamily && d.family === family)
                    ? {
                        ...d,
                        tolerance: change.tolerance,
                        chronoMargin: change.chronoMargin,
                        markRange: (d.name === change.name && change.markRange) || d.markRange,
                      }
                    : d,
                ),
              );
            }
            return result;
          }}
          undo={async (id) => {
            const result = await args.undo(id);
            if ("outcome" in result && result.outcome === "undone") setList(args.disciplines);
            return result;
          }}
          remove={async (name) => {
            const result = await args.remove(name);
            if (!result.error) setList(list.filter((d) => d.name !== name));
            return result;
          }}
        />
      </div>
    );
  },
} satisfies Meta<typeof DisciplineBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The list by family; saving one discipline leaves the others, « Annuler » puts it back. */
export const OneDiscipline: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^100 m/ }));
    const sheet = within(await canvas.findByRole("dialog", { name: "100 m" }));
    const save = sheet.getByRole("button", { name: messages.disciplines.save });
    await expect(save).toBeDisabled();
    await expect(sheet.getByText(text.from("Meeting de Rivemont"))).toBeVisible();

    const margin = sheet.getByRole("textbox", { name: text.margin });
    await userEvent.clear(margin);
    await userEvent.type(margin, "0,25");
    await userEvent.click(save);
    await expect(args.save).toHaveBeenCalledWith({
      name: "100 m",
      tolerance: 0.05,
      chronoMargin: 0.25,
      wholeFamily: false,
    });
    await expect(await sheet.findByRole("status")).toHaveTextContent(
      text.saved("100 m", "Meeting de Rivemont"),
    );

    await userEvent.click(sheet.getByRole("button", { name: text.undo }));
    await expect(args.undo).toHaveBeenCalledWith("line-1");
    await expect(await sheet.findByText(text.undone)).toBeVisible();
    await expect(margin).toHaveValue("0,1");
  },
};

/** « Même tolérance et même marge pour toute la famille ». */
export const WholeFamily: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^200 m/ }));
    const sheet = within(await canvas.findByRole("dialog", { name: "200 m" }));
    await userEvent.click(sheet.getByRole("checkbox", { name: text.wholeFamily("Sprint", 2) }));
    await userEvent.click(sheet.getByRole("button", { name: messages.disciplines.save }));
    await expect(args.save).toHaveBeenCalledWith({
      name: "200 m",
      tolerance: 0.08,
      chronoMargin: 0.1,
      wholeFamily: true,
    });
    await expect(await sheet.findByRole("status")).toHaveTextContent("toute la famille Sprint");
  },
};

/** A refused value keeps what was typed and says why; alone in its family, no checkbox. */
export const Refused: Story = {
  args: { save: fn<SaveRules>(async () => ({ error: "TOLERANCE_INVALID" })), next: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Décathlon/ }));
    const sheet = within(await canvas.findByRole("dialog", { name: "Décathlon" }));
    await expect(sheet.queryByRole("checkbox")).toBeNull();
    const tolerance = sheet.getByRole("textbox", { name: text.tolerance });
    await userEvent.clear(tolerance);
    await userEvent.type(tolerance, "9000");
    await userEvent.click(sheet.getByRole("button", { name: messages.disciplines.save }));
    await expect(await sheet.findByRole("alert")).toHaveTextContent(
      messages.errors.TOLERANCE_INVALID,
    );
    await expect(tolerance).toHaveValue("9000");
  },
};

/** A long name, in the dark, on a narrow phone. */
export const LongNameDark: Story = {
  args: {
    disciplines: [
      discipline(
        "Relais mixte 4x400 mètres sur piste cou.",
        "relay",
        "time",
        0.05,
        0.1,
        { min: 170, max: 250 },
        {
          outThisMonth: { below: 1, above: 0 },
        },
      ),
    ],
  },
  decorators: [
    (Story) => (
      <div className="dark max-w-80 bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
};

/** « À regarder » leads to the discipline; « Prendre » fills the bounds, « Enregistrer » sets them. */
export const BoundsToWatch: Story = {
  play: async ({ args, canvasElement }) => {
    const { bounds, watch, use } = messages.disciplines;
    const canvas = within(canvasElement);
    const card = within(canvas.getByRole("region", { name: watch.title }));
    await userEvent.click(card.getByRole("button", { name: /400 m haies : 6 marques/ }));
    const sheet = within(await canvas.findByRole("dialog", { name: "400 m haies" }));
    await expect(sheet.getByText(use.events("Haies", 31))).toBeVisible();
    await expect(sheet.queryByRole("button", { name: use.remove })).toBeNull();
    await expect(sheet.getByRole("textbox", { name: bounds.max })).toHaveValue("56,00");

    await userEvent.click(sheet.getByRole("button", { name: bounds.take }));
    await expect(sheet.getByRole("textbox", { name: bounds.min })).toHaveValue("43,50");
    await expect(sheet.getByRole("textbox", { name: bounds.max })).toHaveValue("1:05,00");
    await expect(sheet.queryByRole("button", { name: bounds.take })).toBeNull();
    await userEvent.click(sheet.getByRole("button", { name: messages.disciplines.save }));
    await expect(args.save).toHaveBeenCalledWith({
      name: "400 m haies",
      tolerance: 0.2,
      chronoMargin: 0.1,
      wholeFamily: false,
      markRange: { min: 43.5, max: 65 },
    });
    await expect(await sheet.findByRole("status")).toHaveTextContent(
      text.savedBounds("400 m haies"),
    );
  },
};

/** A bound that does not read is refused, and stays as typed. */
export const BoundRefused: Story = {
  args: { save: fn<SaveRules>(async () => ({ error: "MARK_RANGE_INVALID" })) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^100 m/ }));
    const sheet = within(await canvas.findByRole("dialog", { name: "100 m" }));
    const max = sheet.getByRole("textbox", { name: messages.disciplines.bounds.max });
    await userEvent.clear(max);
    await userEvent.type(max, "vite");
    await userEvent.click(sheet.getByRole("button", { name: messages.disciplines.save }));
    await expect(args.save).toHaveBeenCalledWith(
      expect.objectContaining({ markRange: { min: 9, max: NaN } }),
    );
    await expect(await sheet.findByRole("alert")).toHaveTextContent(
      messages.errors.MARK_RANGE_INVALID,
    );
    await expect(max).toHaveValue("vite");
  },
};

/** A discipline never used goes, asked twice. */
export const NeverUsed: Story = {
  play: async ({ args, canvasElement }) => {
    const { use } = messages.disciplines;
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Décathlon/ }));
    const sheet = within(await canvas.findByRole("dialog", { name: "Décathlon" }));
    await userEvent.click(sheet.getByRole("button", { name: use.remove }));
    await expect(args.remove).not.toHaveBeenCalled();
    await userEvent.click(sheet.getByRole("button", { name: use.confirm }));
    await expect(args.remove).toHaveBeenCalledWith("Décathlon");
    await expect(await sheet.findByText(use.removed("Décathlon"))).toBeVisible();
  },
};

export const Empty: Story = { args: { disciplines: [] } };
