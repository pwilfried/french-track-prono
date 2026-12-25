import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { Discipline } from "@/domain/discipline";

import { DisciplineBoard, type SaveRules } from "./discipline-board";

const text = messages.disciplines.rules;

const discipline = (
  name: string,
  family: Discipline["family"],
  unit: Discipline["unit"],
  tolerance: number,
  chronoMargin: number,
): Discipline => ({ name, family, unit, lowerIsBetter: unit === "time", tolerance, chronoMargin });

const DISCIPLINES = [
  discipline("100 m", "sprint", "time", 0.05, 0.1),
  discipline("200 m", "sprint", "time", 0.08, 0.1),
  discipline("400 m haies", "hurdles", "time", 0.2, 0.1),
  discipline("Saut en longueur", "horizontal_jumps", "distance", 0.05, 0.05),
  discipline("Décathlon", "combined", "points", 50, 50),
];

const meta = {
  title: "Back-office/Disciplines",
  component: DisciplineBoard,
  args: {
    disciplines: DISCIPLINES,
    next: "Meeting de Rivemont",
    save: fn<SaveRules>(async () => ({ undoId: "line-1" })),
    undo: fn(async () => ({ outcome: "undone" as const })),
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
                    ? { ...d, tolerance: change.tolerance, chronoMargin: change.chronoMargin }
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
      discipline("Relais mixte 4x400 mètres sur piste cou.", "relay", "time", 0.05, 0.1),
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

export const Empty: Story = { args: { disciplines: [] } };
