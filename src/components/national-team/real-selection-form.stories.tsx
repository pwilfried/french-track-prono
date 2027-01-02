import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { RealSelectionForm } from "./real-selection-form";
import { ATHLETES } from "./story-team";

const french = ATHLETES.map((a) => ({ ...a, variants: [] }));
const inApp = (...names: string[]) => names.map((name) => ({ athleteId: name, name }));

const meta = {
  title: "Ma sélection/RealSelectionForm",
  component: RealSelectionForm,
  args: {
    french,
    published: null,
    dates: { announcedOn: "2027-08-02", nextOn: null },
    publish: fn(async () => ({})),
    create: fn(async () => ({})),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RealSelectionForm>;

export default meta;
type Story = StoryObj<typeof meta>;

const paste = async (canvasElement: HTMLElement, names: string) => {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByLabelText(/Colle les noms/));
  await userEvent.paste(names);
  return canvas;
};

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "Publier la sélection" }),
    ).toBeDisabled();
  },
};

/** A name almost recognised blocks the publication until it is answered; the answer can be undone. */
export const ToCheck: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = await paste(canvasElement, "MOREAU Inès\nElsa Garnié\nZoé Roche");
    await expect(
      await canvas.findByRole("button", { name: "Encore 1 nom à vérifier" }),
    ).toBeDisabled();
    await expect(canvas.getByText("C'est Elsa Garnier, 1500 m ?")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /^Non, Elsa Garnié/ }));
    await expect(await canvas.findByRole("button", { name: "Créer cet athlète" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /^Annuler la réponse/ }));
    await userEvent.click(await canvas.findByRole("button", { name: /^Oui, Elsa Garnié/ }));
    await userEvent.click(await canvas.findByRole("button", { name: "Publier la sélection" }));
    await waitFor(() =>
      expect(args.publish).toHaveBeenCalledWith({
        text: "MOREAU Inès\nElsa Garnié\nZoé Roche",
        answers: [{ name: "Elsa Garnié", athleteId: "Elsa Garnier", same: true }],
        announcedOn: "2027-08-02",
        nextOn: null,
      }),
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent("Sélection publiée");
  },
};

/** The app does not know two of them: they are created once their gender is chosen. */
export const Missing: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = await paste(canvasElement, "Inès Moreau\nLina Caron\nGaël Morin");
    const create = await canvas.findByRole("button", { name: "Créer ces 2 athlètes" });
    await userEvent.click(
      within(canvas.getByRole("group", { name: "Lina Caron" })).getByLabelText("Femme"),
    );
    await expect(create).toBeDisabled();
    await userEvent.click(
      within(canvas.getByRole("group", { name: "Gaël Morin" })).getByLabelText("Homme"),
    );
    await userEvent.click(create);
    await waitFor(() =>
      expect(args.create).toHaveBeenCalledWith([
        { name: "Lina Caron", gender: "F" },
        { name: "Gaël Morin", gender: "M" },
      ]),
    );
  },
};

/** Back for a second wave: the list published is there, and a name taken out is said. */
export const SecondWave: Story = {
  args: { published: { athletes: inApp("Inès Moreau", "Zoé Roche") } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText(/Colle les noms/)).toHaveValue("Inès Moreau\nZoé Roche");
    await expect(canvas.getByRole("button", { name: "Publier à nouveau" })).toBeEnabled();
    await userEvent.clear(canvas.getByLabelText(/Colle les noms/));
    await paste(canvasElement, "Zoé Roche\nHugo Fabre");
    await expect(await canvas.findByText(/la publication le retire : Inès Moreau\./)).toBeVisible();
  },
};

const homo = (athleteId: string, gender: "F" | "M") => ({
  athleteId,
  name: "Camille Homo",
  gender,
  disciplines: [{ name: "100 m", family: "sprint" as const }],
  variants: [],
});
const withBoth = [...french, homo("w", "F"), homo("m", "M")];

/** A man and a woman share a name (#3343): the question says the sex, and how to write both. */
export const SameNameOtherSex: Story = {
  args: { french: withBoth },
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, "Camille Homo");
    await expect(await canvas.findByText("C'est Camille Homo, une femme, 100 m ?")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /^Non, Camille Homo/ }));
    await expect(await canvas.findByText("C'est Camille Homo, un homme, 100 m ?")).toBeVisible();
    await expect(canvas.getByText("Camille Homo n'est pas Camille Homo, une femme")).toBeVisible();
    await userEvent.clear(canvas.getByLabelText(/Colle les noms/));
    await paste(canvasElement, "Camille Homo, femmes\nCamille Homo, hommes");
    await expect(await canvas.findByRole("button", { name: "Publier la sélection" })).toBeEnabled();
  },
};

/** Both are published: the list that comes back still tells one from the other. */
export const SecondWaveSameName: Story = {
  args: {
    french: withBoth,
    published: {
      athletes: [
        { athleteId: "w", name: "Camille Homo" },
        { athleteId: "m", name: "Camille Homo" },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText(/Colle les noms/)).toHaveValue(
      "Camille Homo, femmes\nCamille Homo, hommes",
    );
    await expect(canvas.getByRole("button", { name: "Publier à nouveau" })).toBeEnabled();
  },
};

export const Refused: Story = {
  args: { publish: fn(async () => ({ error: "La vraie sélection n'a pas pu être chargée." })) },
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, "Inès Moreau");
    const publish = canvas.getByRole("button", { name: "Publier la sélection" });
    await waitFor(() => expect(publish).toBeEnabled());
    await userEvent.click(publish);
    await expect(await canvas.findByRole("alert")).toBeVisible();
    // What was pasted stays.
    await expect(canvas.getByLabelText(/Colle les noms/)).toHaveValue("Inès Moreau");
  },
};

export const LongNamesAndUnreadableLine: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await paste(
      canvasElement,
      "Marie-Emmanuelle Vandenbroucke-Delacroix-Montmorency\n4x100 m : liste à venir !",
    );
    await expect(await canvas.findByText(/Cette ligne n'est pas un nom/)).toBeVisible();
  },
};
