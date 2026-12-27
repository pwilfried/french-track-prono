import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { PUBLIC_LEAGUE_JOKERS } from "@/domain/league-joker-choice";
import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import { PREDICTION_JOKERS } from "@/domain/league-jokers";
import { PUBLIC_MANAGER_JOKERS } from "@/domain/manager-joker-choice";
import { MANAGER_JOKERS } from "@/domain/manager-jokers";

import { JokerChoicePicker, JokerOffer, LeagueJokerList } from "./joker-choice";

const text = messages.leagueJokers;
const manager = messages.managerJokers;

const meta = {
  title: "Leagues/JokerChoicePicker",
  component: JokerChoicePicker,
  args: { available: PREDICTION_JOKERS },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JokerChoicePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** On arrival: « Classique » chosen, its 5 cards shown, the 9 cards folded. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: new RegExp(text.choose.setName.classic) }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("button", { name: text.choose.open })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(canvas.queryByRole("checkbox")).toBeNull();
    await expect(canvasElement.querySelectorAll('input[name="joker"]')).toHaveLength(5);
  },
};

/** Unfolded, a sixth card is refused on the card; taking one back makes room. */
export const SixthCardRefused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.choose.open }));
    await expect(canvas.getByText(text.choose.count(5, 5))).toBeVisible();
    await expect(canvas.getByText(text.effect(DEFAULT_JOKER_VALUES).chrono)).toBeVisible();
    await userEvent.click(canvas.getByRole("checkbox", { name: /Chrono/ }));
    await expect(canvas.getByRole("alert")).toHaveTextContent(text.choose.full);
    await expect(canvas.getByRole("checkbox", { name: /Chrono/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await userEvent.click(canvas.getByRole("checkbox", { name: /Double/ }));
    await userEvent.click(canvas.getByRole("checkbox", { name: /Chrono/ }));
    await expect(canvas.getByRole("checkbox", { name: /Chrono/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** « Chaos » in one tap: its 5 cards replace the others. */
export const Chaos: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: new RegExp(text.choose.setName.chaos) }),
    );
    await expect(
      canvas.getByRole("button", { name: new RegExp(text.choose.setName.chaos) }),
    ).toHaveAttribute("aria-pressed", "true");
    const sent = [...canvasElement.querySelectorAll<HTMLInputElement>('input[name="joker"]')];
    await expect(sent.map((i) => i.value)).toEqual([
      "double",
      "all_or_nothing",
      "sabotage",
      "mirror",
      "chrono",
    ]);
  },
};

/** Fewer than 5 cards (one turned off since): unfolded, no ready-made set is pressed. */
export const Missing: Story = {
  args: { initial: ["double", "spy", "outsider"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.choose.count(3, 5))).toBeVisible();
    for (const name of [text.choose.setName.classic, text.choose.setName.chaos]) {
      await expect(canvas.getByRole("button", { name: new RegExp(name) })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
  },
};

/** 3 jokers left on (#2549): all chosen, 3 cards asked, no ready-made set that cannot be had. */
export const FewLeft: Story = {
  args: { available: ["sabotage", "mirror", "chrono"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.choose.text(3))).toBeVisible();
    await expect(canvas.queryByRole("group", { name: text.choose.sets })).toBeNull();
    const sent = [...canvasElement.querySelectorAll<HTMLInputElement>('input[name="joker"]')];
    await expect(sent.map((i) => i.value)).toEqual(["sabotage", "mirror", "chrono"]);
    await userEvent.click(canvas.getByRole("button", { name: text.choose.open }));
    await expect(canvas.getByText(text.choose.count(3, 3))).toBeVisible();
    await userEvent.click(canvas.getByRole("checkbox", { name: /Chrono/ }));
    await expect(canvas.getByText(text.choose.count(2, 3))).toBeVisible();
  },
};

/** Every joker turned off (#2549): nothing to choose, it says so. */
export const NoneLeft: Story = {
  args: { available: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.choose.none)).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvasElement.querySelector('input[name="joker"]')).toBeNull();
  },
};

/** Manager, 2 jokers left on (#2549): both chosen, 2 cards asked. */
export const ManagerFewLeft: Story = {
  args: { game: "manager", available: ["captain", "scout"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.choose.count(2, 2))).toBeVisible();
    await expect(canvas.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
  },
};

/** A public league: its 4 fixed cards, nothing to choose. */
export const PublicLeague: Story = {
  args: { isPublic: true, publicJokers: PUBLIC_LEAGUE_JOKERS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.choose.publicText)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: text.choose.open })).toBeNull();
    await expect(canvas.getByText(text.effect(DEFAULT_JOKER_VALUES).cocorico)).toBeVisible();
  },
};

/** At 320 px, each card's sentence wraps, never cut. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="game-night w-[320px] p-2">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.choose.open }));
    await expect(canvas.getByText(text.effect(DEFAULT_JOKER_VALUES).spy)).toBeVisible();
  },
};

/** Manager (#2212): the proposed selection, the 8 cards shown, no ready-made set, no fold. */
export const Manager: Story = {
  args: { game: "manager", available: MANAGER_JOKERS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("group", { name: text.choose.sets })).toBeNull();
    await expect(canvas.queryByRole("button", { name: text.choose.open })).toBeNull();
    await expect(canvas.getAllByRole("checkbox")).toHaveLength(8);
    await expect(canvas.getByText(text.choose.count(5, 5))).toBeVisible();
    await expect(canvas.getByText(manager.sentence(DEFAULT_JOKER_VALUES).scout)).toBeVisible();
    await expect(canvas.getByText(manager.choose.until)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: manager.choose.reset })).toBeNull();
    const sent = [...canvasElement.querySelectorAll<HTMLInputElement>('input[name="joker"]')];
    await expect(sent.map((i) => i.value)).toEqual([
      "captain",
      "extended_bench",
      "coaching",
      "home_advantage",
      "express_transfer",
    ]);
  },
};

/** Manager, one card taken back: « Choisis encore 1 carte », and the selection comes back. */
export const ManagerMissing: Story = {
  args: { game: "manager", available: MANAGER_JOKERS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox", { name: /Transfert express/ }));
    await expect(canvas.getByText(text.choose.count(4, 5))).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: manager.choose.reset }));
    await expect(canvas.getByText(text.choose.count(5, 5))).toBeVisible();
    await expect(canvas.getByRole("checkbox", { name: /Transfert express/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  },
};

/** A public Manager league: its 4 fixed cards, nothing to choose. */
export const ManagerPublic: Story = {
  args: {
    game: "manager",
    available: MANAGER_JOKERS,
    isPublic: true,
    publicJokers: PUBLIC_MANAGER_JOKERS,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.choose.publicText)).toBeVisible();
    await expect(canvas.queryByRole("checkbox")).toBeNull();
    await expect(
      canvas.getByText(manager.sentence(DEFAULT_JOKER_VALUES).personal_best),
    ).toBeVisible();
  },
};

/** Manager at 320 px, a joker turned on recently: each sentence wraps, « Nouveau » shows. */
export const ManagerNarrow: Story = {
  args: { game: "manager", available: MANAGER_JOKERS, fresh: ["scout"] },
  decorators: [
    (Story) => (
      <div className="game-night w-[320px] p-2">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(manager.sentence(DEFAULT_JOKER_VALUES).coaching)).toBeVisible();
    await expect(canvas.getByText(text.choose.fresh)).toBeVisible();
  },
};

/** The list read only: before joining, for the members. */
export const ReadOnlyList: StoryObj<typeof LeagueJokerList> = {
  render: () => (
    <LeagueJokerList
      jokers={["sabotage", "mirror", "double"]}
      values={{ ...DEFAULT_JOKER_VALUES, sabotage: 25, double: 2.5 }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/il perd 25 % de ses points/)).toBeVisible();
    await expect(canvas.getByText(/×2,5/)).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** A league made before v0.65 keeps its 9 cards: the list is open, it says to keep 5, on two rows. */
export const LeagueBeforeV065: Story = {
  args: { initial: PREDICTION_JOKERS },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const extra = PREDICTION_JOKERS.length - 5;
    await expect(canvas.getByRole("button", { name: text.choose.close })).toBeVisible();
    await expect(canvas.getByText(text.choose.excess(extra))).toBeVisible();
    await userEvent.click(canvas.getAllByRole("checkbox", { checked: true })[0]);
    await expect(canvas.getByText(text.choose.excess(extra - 1))).toBeVisible();
  },
};

/** A joker the admin turned on recently says « Nouveau », and is not chosen by itself (#2043). */
export const NewJoker: Story = {
  args: { fresh: ["cocorico"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.choose.open }));
    const card = canvas.getByRole("checkbox", { name: /Cocorico/ });
    await expect(card).toHaveTextContent(text.choose.fresh);
    await expect(card).toHaveAttribute("aria-checked", "false");
    await expect(canvas.getAllByText(text.choose.fresh)).toHaveLength(1);
    await expect(canvas.getByText(text.choose.count(5, 5))).toBeVisible();
  },
};

/** For the creator of a league not started: the jokers turned on since, a link to swap a card. */
export const Offer: StoryObj<typeof JokerOffer> = {
  render: () => <JokerOffer href="/ligues/x/jokers" names={[text.name.cocorico]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: text.offer.title([text.name.cocorico]) }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.offer.link })).toHaveAttribute(
      "href",
      "/ligues/x/jokers",
    );
  },
};

/** Long names: several jokers at once, at 320 px. */
export const OfferLongText: StoryObj<typeof JokerOffer> = {
  render: () => (
    <div className="max-w-[320px]">
      <JokerOffer
        href="/ligues/x/jokers"
        names={[text.name.cocorico, text.name.all_or_nothing, text.name.safety_net]}
      />
    </div>
  ),
};

/** The Manager list read only: before joining a Manager league (#2212), with the values set (#2377). */
export const ManagerReadOnlyList: StoryObj<typeof LeagueJokerList> = {
  render: () => (
    <LeagueJokerList
      game="manager"
      jokers={["captain", "coaching", "home_advantage"]}
      values={{ ...DEFAULT_JOKER_VALUES, captain: 2.5, home_advantage: 8 }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Les points d'un titulaire comptent ×2,5.")).toBeVisible();
    await expect(canvas.getByText("À domicile, + 8 % sur ta journée.")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
