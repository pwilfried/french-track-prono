import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { NationalTeamPlay } from "./national-team-play";
import { ATHLETES, teamOf } from "./story-team";

const meta = {
  title: "Ma sélection/NationalTeamPlay",
  component: NationalTeamPlay,
  args: {
    team: teamOf(3, 4),
    athletes: ATHLETES,
    path: "/competitions/mondiaux/selection",
    competition: "Mondiaux de Pékin",
    save: fn(async () => ({})),
  },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NationalTeamPlay>;

export default meta;
type Story = StoryObj<typeof meta>;

const open = (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  return {
    canvas,
    team: within(canvas.getByRole("region", { name: "Tes athlètes" })),
    list: within(canvas.getByRole("region", { name: "Athlètes français" })),
    says: (line: string) => waitFor(() => expect(canvas.getByText(line)).toBeVisible()),
  };
};

/** A pick is saved at once and joins the track; tapping a singlet takes the athlete out. */
export const Composing: Story = {
  play: async ({ canvasElement, args }) => {
    const { team, list, says } = open(canvasElement);
    await says("Il faut encore au moins 2 femmes et 1 homme.");
    await userEvent.click(list.getByRole("button", { name: "Choisir Zoé Roche" }));
    await expect(args.save).toHaveBeenLastCalledWith("Zoé Roche", true);
    await expect(team.getByRole("button", { name: "Retirer Zoé Roche" })).toBeVisible();
    await says("Il faut encore au moins 1 femme et 1 homme.");
    await userEvent.click(team.getByRole("button", { name: "Retirer Zoé Roche" }));
    await expect(args.save).toHaveBeenLastCalledWith("Zoé Roche", false);
    await expect(list.getByRole("button", { name: "Choisir Zoé Roche" })).toBeEnabled();
    await says("Il faut encore au moins 2 femmes et 1 homme.");
  },
};

export const Empty: Story = {
  args: { team: teamOf(0, 0) },
  play: async ({ canvasElement }) => {
    const { team, says } = open(canvasElement);
    await expect(team.queryByRole("button")).toBeNull();
    await says("Il faut encore au moins 5 femmes et 5 hommes.");
  },
};

/** Ten men: the five places left are kept for women. */
export const MenFull: Story = {
  args: { team: teamOf(0, 10) },
  play: async ({ canvasElement }) => {
    const { list, says } = open(canvasElement);
    await says("Les 5 dernières places sont pour des femmes.");
    await userEvent.click(list.getByRole("button", { name: "Hommes" }));
    await userEvent.click(list.getByRole("button", { name: "Voir plus" }));
    await expect(list.getByRole("button", { name: "Choisir Malo Camara" })).toBeDisabled();
    await userEvent.click(list.getByRole("button", { name: "Tous" }));
    await expect(list.getByRole("button", { name: "Choisir Inès Moreau" })).toBeEnabled();
  },
};

/** The minimum of each gender is reached: the rest is free. */
export const FreePlaces: Story = {
  args: { team: teamOf(5, 9) },
  play: async ({ canvasElement }) => {
    await open(canvasElement).says("Enregistré. Encore 1 place, choisis qui tu veux.");
  },
};

export const Complete: Story = {
  args: { team: teamOf(7, 8) },
  play: async ({ canvasElement }) => {
    const { canvas, list, says } = open(canvasElement);
    await says("Complet et enregistré. Retire un athlète pour changer.");
    await expect(canvas.getByRole("button", { name: "Partager ma sélection" })).toBeVisible();
    await userEvent.type(list.getByRole("searchbox"), "brun");
    await expect(list.getByRole("button", { name: "Choisir Sarah Brun" })).toBeDisabled();
  },
};

/** The search takes a name or an event, whatever the accents; the family and the gender add up. */
export const Searching: Story = {
  play: async ({ canvasElement }) => {
    const { list } = open(canvasElement);
    await expect(list.getAllByRole("listitem")).toHaveLength(8);
    await userEvent.type(list.getByRole("searchbox"), "perche");
    await expect(list.getByRole("status")).toHaveTextContent("2 athlètes");
    await userEvent.click(list.getByRole("button", { name: "Femmes" }));
    await expect(list.getByRole("status")).toHaveTextContent("1 athlète");
    await userEvent.selectOptions(list.getByRole("combobox"), "Lancers");
    await expect(list.getByText("Aucun athlète ne correspond.")).toBeVisible();
    await userEvent.click(list.getByRole("button", { name: "Tout afficher" }));
    await expect(list.getAllByRole("listitem")).toHaveLength(8);
  },
};

let release: (() => void) | undefined;
/** While a change is on its way the line says so; the next ones wait their turn, in order. */
export const Saving: Story = {
  args: {
    team: teamOf(7, 8),
    save: fn(() => new Promise<{ error?: string }>((done) => (release = () => done({})))),
  },
  play: async ({ canvasElement, args }) => {
    const { team, list, says } = open(canvasElement);
    await userEvent.click(team.getByRole("button", { name: "Retirer Inès Moreau" }));
    await says("Enregistrement en cours…");
    await userEvent.type(list.getByRole("searchbox"), "brun");
    await userEvent.click(list.getByRole("button", { name: "Choisir Sarah Brun" }));
    await expect(args.save).toHaveBeenCalledTimes(1);
    release?.();
    await waitFor(() => expect(args.save).toHaveBeenLastCalledWith("Sarah Brun", true));
    release?.();
    await says("Complet et enregistré. Retire un athlète pour changer.");
  },
};

/** A refused pick leaves the team, and the reason stays on screen. */
export const Refused: Story = {
  args: {
    save: fn(async () => ({
      error: "Trop tard : les sélections sont fermées, plus rien ne change.",
    })),
  },
  play: async ({ canvasElement }) => {
    const { canvas, team, list } = open(canvasElement);
    await userEvent.click(list.getByRole("button", { name: "Choisir Zoé Roche" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/Trop tard/);
    await expect(team.queryByRole("button", { name: "Retirer Zoé Roche" })).toBeNull();
  },
};

/** Long names wrap, at 320 px. */
export const LongNames: Story = {
  args: {
    athletes: [
      {
        athleteId: "long",
        name: "Marie-Emmanuelle Vandenbroucke-Castelnaudary",
        gender: "F",
        disciplines: [
          { name: "3000 m steeple", family: "long" },
          { name: "10 000 m", family: "long" },
        ],
      },
    ],
    team: teamOf(0, 0),
  },
  decorators: [
    (Story) => (
      <div className="max-w-80">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const { list } = open(canvasElement);
    await userEvent.click(list.getByRole("button", { name: /^Choisir Marie/ }));
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
