import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { messages } from "../../messages.fr";
import { EditProfileForm } from "./edit-profile-form";

const disciplines = [
  { name: "100 m", family: "sprint" as const },
  { name: "100 m haies", family: "hurdles" as const },
  { name: "Longueur", family: "horizontal_jumps" as const },
];

const initial = {
  pseudo: "Léa",
  sex: "F",
  disciplines: ["100 m", "Longueur"],
  club: null,
  newClubName: "",
  newClubCity: "",
  familyRanking: false,
};

const meta = {
  title: "Profile/EditProfileForm",
  component: EditProfileForm,
  args: {
    initial,
    outfit: { ...DEFAULT_OUTFIT, number: 12 },
    disciplines,
    clubValidated: null,
    save: async (state) => state,
    searchClubs: async () => [],
  },
} satisfies Meta<typeof EditProfileForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LivePreview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const preview = (pseudo: string) =>
      canvas.getByRole("img", { name: `Lièvre en maillot, dossard 12, ${pseudo}` });
    await expect(preview("Léa")).toBeInTheDocument();
    const pseudo = canvas.getByLabelText(messages.editProfile.pseudoLabel);
    await userEvent.clear(pseudo);
    await expect(preview(messages.editProfile.emptyPseudo)).toBeInTheDocument();
    await userEvent.type(pseudo, "Nina");
    await expect(preview("Nina")).toBeInTheDocument();
  },
};

export const PrivateFoldedThenOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("button", { name: /Privé : sexe et disciplines/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveTextContent("Femme, 100 m, Longueur");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByText(messages.editProfile.privateHint)).toBeVisible();
  },
};

export const PrivateOpenWhenItCarriesTheError: Story = {
  args: { initial: { ...initial, error: "SEX_INVALID" } },
  play: async ({ canvasElement }) => {
    const toggle = within(canvasElement).getByRole("button", {
      name: /Privé : sexe et disciplines/,
    });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  },
};

/** Come from « Choisir ma discipline » (#1342): « Privé » opens, the switch off by default. */
export const ChooseMyDiscipline: Story = {
  args: { openPrivate: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("button", { name: /Privé : sexe et disciplines/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const agreement = canvas.getByRole("switch", {
      name: messages.familyRanking.switchLabel,
    });
    await expect(agreement).toHaveAttribute("aria-checked", "false");
    await userEvent.click(agreement);
    await expect(
      canvas.getByText("Activé : tu apparais chez les guépards et les kangourous."),
    ).toBeVisible();
  },
};

export const LongPseudo: Story = {
  args: { initial: { ...initial, pseudo: "Un pseudo vraiment très très long, quarante c" } },
};

/** The network cuts the save (#2959): every field stays as chosen, those React would reset too. */
export const ConnectionLost: Story = {
  args: {
    openPrivate: true,
    save: async () => {
      throw new TypeError("Failed to fetch");
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pseudo = canvas.getByLabelText(messages.editProfile.pseudoLabel);
    await userEvent.clear(pseudo);
    await userEvent.type(pseudo, "Nina");
    await userEvent.click(canvas.getByRole("radio", { name: messages.welcome.sexM }));
    await userEvent.click(canvas.getByRole("button", { name: messages.editProfile.save }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      messages.errors.CONNECTION_LOST,
    );
    await expect(pseudo).toHaveValue("Nina");
    await expect(canvas.getByRole("radio", { name: messages.welcome.sexM })).toBeChecked();
  },
};
