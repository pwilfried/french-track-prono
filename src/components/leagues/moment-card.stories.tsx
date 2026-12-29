import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { FeedMoment } from "@/domain/league-moments";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { MomentCard } from "./moment-card";

const text = messages.leagues.feed;
/** Testing Library reads no-break spaces (« 100 m ») as plain spaces. */
const plain = (value: string) => value.replace(/\u00a0/g, " ");

/** The pseudo is in bold (#2354), so a sentence spans several nodes: match the whole sentence. */
const sentence = (canvas: ReturnType<typeof within>, expected: string | RegExp) =>
  canvas.getByText((_content: string, el: Element | null) => {
    if (el?.tagName !== "SPAN" || !el.classList.contains("break-words")) return false;
    const content = (el.textContent ?? "").replace(/\u00a0/g, " ");
    return typeof expected === "string" ? content === plain(expected) : expected.test(content);
  });

const base: FeedMoment = {
  key: "perfect_podium:e1:u1",
  kind: "perfect_podium",
  happenedAt: "2026-11-15T19:00:00.000Z",
  pseudo: "Flèche du Nord",
  outfit: { ...DEFAULT_OUTFIT, number: 23, color: "blue" },
  competitionName: "Meeting de Paris",
  event: { discipline: "100 m", gender: "F" },
};

const meta = {
  title: "Leagues/MomentCard",
  component: MomentCard,
  args: { moment: base },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MomentCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A member found the perfect podium of an event. */
export const PerfectPodium: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.label.perfect_podium)).toBeVisible();
    await expect(
      sentence(
        canvas,
        plain(text.text.perfect_podium("Flèche du Nord", messages.events.name("100 m", "F"))),
      ),
    ).toBeVisible();
  },
};

/** The 1st place of the league changed. */
export const NewLeader: Story = {
  args: { moment: { ...base, key: "new_leader", kind: "new_leader" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.label.new_leader)).toBeVisible();
  },
};

/** The final result of a Manager duel, with both scores. */
export const DuelResult: Story = {
  args: {
    moment: {
      ...base,
      key: "duel",
      kind: "duel_result",
      otherPseudo: "Perche Dorée",
      scores: [3120, 2985],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      sentence(
        within(canvasElement),
        text.text.duel_result("Flèche du Nord", "Perche Dorée", [3120, 2985]),
      ),
    ).toBeVisible();
  },
};

/** The winner left the Manager league since (#2954): the score stays, under one name. */
export const DuelPlayerLeft: Story = {
  args: {
    moment: {
      ...base,
      key: "duel-left",
      kind: "duel_result",
      pseudo: null,
      outfit: undefined,
      otherPseudo: "Perche Dorée",
      scores: [9104, 8979],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      sentence(within(canvasElement), "Joueur parti bat Perche Dorée 9104 à 8979."),
    ).toBeVisible();
  },
};

/** The athletes a player won in a mercato round: one card, folded names and prices (#979). */
export const MercatoWin: Story = {
  args: {
    moment: {
      ...base,
      key: "mercato_win:1:u1",
      kind: "mercato_win",
      round: 1,
      price: 40,
      athletes: [
        { name: "Athlète Inventée", price: 22 },
        { name: "Coureuse Imaginaire", price: 12 },
        { name: "Sauteur Fictif", price: 5 },
        { name: "Lanceuse Rêvée", price: 1 },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.label.mercato_win)).toBeVisible();
    await expect(sentence(canvas, text.text.mercato_win("Flèche du Nord", 4, 1, 40))).toBeVisible();
    // Folded: the names show once the card is opened.
    await expect(canvas.getByText("Athlète Inventée")).not.toBeVisible();
    await userEvent.click(canvas.getByText(text.athletes));
    await expect(canvas.getByText("Athlète Inventée")).toBeVisible();
    await expect(canvas.getByText(text.credits(1))).toBeVisible();
  },
};

/** A very long athlete name wraps inside the opened card. */
export const MercatoLongName: Story = {
  args: {
    moment: {
      ...base,
      key: "mercato_win:2:u1",
      kind: "mercato_win",
      round: 2,
      price: 120,
      athletes: [
        { name: "Marie-Charlotte Bernadette Inventée de la Fontaine-Imaginaire", price: 120 },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByText(text.athletes));
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** A draw: both players named, the same score. */
export const DuelDraw: Story = {
  args: {
    moment: {
      ...base,
      key: "draw",
      kind: "duel_result",
      otherPseudo: "Perche Dorée",
      scores: [3000, 3000],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      sentence(
        within(canvasElement),
        text.text.duel_result("Flèche du Nord", "Perche Dorée", [3000, 3000]),
      ),
    ).toBeVisible();
  },
};

/** A new badge level, named with its level. */
export const Badge: Story = {
  args: {
    moment: { ...base, key: "badge", kind: "badge", badge: "nostradamus", level: "gold" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.label.badge)).toBeVisible();
    await expect(
      sentence(canvas, text.text.badge("Flèche du Nord", "Nostradamus", "en or")),
    ).toBeVisible();
  },
};

/** A run of scoring predictions. */
export const Streak: Story = {
  args: { moment: { ...base, key: "streak", kind: "streak", length: 7 } },
  play: async ({ canvasElement }) => {
    await expect(
      sentence(within(canvasElement), text.text.streak("Flèche du Nord", 7)),
    ).toBeVisible();
  },
};

/** A member left the league (#1202): their points stay. */
export const MemberLeft: Story = {
  args: { moment: { ...base, key: "member_left", kind: "member_left" } },
  play: async ({ canvasElement }) => {
    await expect(
      sentence(within(canvasElement), text.text.member_left("Flèche du Nord", false)),
    ).toBeVisible();
  },
};

/** A member removed by the creator (#1202). */
export const MemberRemoved: Story = {
  args: { moment: { ...base, key: "member_removed", kind: "member_left", removed: true } },
  play: async ({ canvasElement }) => {
    await expect(
      sentence(within(canvasElement), text.text.member_left("Flèche du Nord", true)),
    ).toBeVisible();
  },
};

/** A long pseudo and a long event name wrap on a phone, nothing overflows. */
export const LongText: Story = {
  args: {
    moment: {
      ...base,
      pseudo: "Supercalifragilistique du demi-fond",
      event: {
        discipline: "Relais 4x400 m, finale des Championnats d'Europe par équipes",
        gender: "X",
      },
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** The final podium of a league, told once (#1134): the three medals, then the gold statuette. */
export const TrophyPodium: Story = {
  args: {
    moment: {
      ...base,
      key: "trophy:2026:league:L",
      kind: "trophy",
      trophy: {
        kind: "league",
        animal: "guepard",
        podium: [
          { pseudo: "Flèche du Nord", metal: "gold" },
          { pseudo: "Gazelle", metal: "silver" },
          { pseudo: "Le Lièvre", metal: "bronze" },
        ],
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.label.trophy)).toBeVisible();
    await expect(sentence(canvas, /1er Flèche du Nord 2e Gazelle 3e Le Lièvre/)).toBeVisible();
    await expect(sentence(canvas, /décroche le Guépard d'or/)).toBeVisible();
  },
};

/** The podium made again after an exclusion (#1316): nobody is named, no bib. */
export const TrophyPodiumUpdated: Story = {
  args: {
    moment: {
      ...base,
      key: "trophy:2026:league:L:updated:a,b,c",
      kind: "trophy",
      trophy: { kind: "league", animal: "guepard", updated: true },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(sentence(canvas, /Podium mis à jour/)).toBeVisible();
    await expect(canvas.queryByText(new RegExp(base.pseudo!))).toBeNull();
  },
};

/** The best evening of the league (#1134), with its points. */
export const TrophyChrono: Story = {
  args: {
    moment: {
      ...base,
      key: "trophy:2026:chrono:L:u1",
      kind: "trophy",
      trophy: { kind: "chrono", points: 84 },
    },
  },
  play: async ({ canvasElement }) => {
    await expect(sentence(within(canvasElement), /84 points en une soirée/)).toBeVisible();
  },
};

/** A Record de ligue, and a podium of long pseudos: nothing overflows on a phone. */
export const TrophyLongText: Story = {
  args: {
    moment: {
      ...base,
      key: "trophy:2026:league:L",
      kind: "trophy",
      pseudo: "Supercalifragilistique du demi-fond",
      trophy: {
        kind: "league",
        animal: "kangourou",
        podium: [
          { pseudo: "Supercalifragilistique du demi-fond", metal: "gold" },
          { pseudo: "Gazelle des Plateaux", metal: "silver" },
          { pseudo: "Gazelle des Plateaux 2", metal: "silver" },
        ],
      },
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** A sabotage (#1262): who sabotaged whom, then the target's points struck and halved, in pink. */
export const Sabotage: Story = {
  args: {
    moment: {
      ...base,
      key: "sabotage",
      kind: "sabotage",
      otherPseudo: "Gazelle Pressée",
      before: 42,
      points: 21,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.label.sabotage)).toBeVisible();
    await expect(canvas.getByText(plain(text.sabotaged.points(42)))).toBeVisible();
    await expect(canvas.getByText(plain(text.sabotaged.points(21)))).toBeVisible();
  },
};

/** A mirror (#1262): the leader's points + 5, in green. */
export const Mirror: Story = {
  args: {
    moment: {
      ...base,
      key: "mirror",
      kind: "mirror",
      otherPseudo: "Gazelle Pressée",
      leaderPoints: 21,
      points: 26,
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(plain(text.mirrored(21, "Gazelle Pressée", 5, 26))),
    ).toBeVisible();
  },
};

/** A sabotage that missed (#1262), as its author alone reads it: the bomb back in the hand. */
export const SabotageMissed: Story = {
  args: {
    moment: {
      ...base,
      key: "sabotage_missed",
      kind: "sabotage_missed",
      otherPseudo: "Le plus long pseudo jamais vu sur une piste",
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.label.sabotage_missed)).toBeVisible();
  },
};
