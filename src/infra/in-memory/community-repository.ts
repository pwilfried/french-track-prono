import type { CommunityRepository } from "@/application/community";
import type { AdminAnnouncement, Poll } from "@/domain/community";

type StoredPoll = {
  poll: Omit<Poll, "myChoice" | "votes">;
  createdAt: number;
  ballots: Map<string, number>;
};

/**
 * Test double of the CommunityRepository port: one store, seen by each player through
 * `as(viewerId)` (an admin through `as(id, { admin: true })`). Like the database, the votes of a
 * poll are readable once the viewer voted, once it is closed, or by an admin.
 */
export function createInMemoryCommunityStore(world: { now?: () => Date } = {}): {
  as(viewerId: string, options?: { admin?: boolean }): CommunityRepository;
  /** The ids of the announcements and polls published with « Prévenir les joueurs » (#1216). */
  notified(): string[];
} {
  const now = world.now ?? (() => new Date());
  const announcements: { announcement: AdminAnnouncement; order: number }[] = [];
  const visible = ({ announcement: a }: { announcement: AdminAnnouncement }) =>
    Date.parse(a.publishedAt) <= now().getTime() &&
    (a.removeAt === null || Date.parse(a.removeAt) > now().getTime());
  const polls: StoredPoll[] = [];
  const notified: string[] = [];
  let order = 0;
  let ids = 0;

  const as = (viewerId: string, options: { admin?: boolean } = {}): CommunityRepository => ({
    async announcements() {
      return announcements
        .filter(visible)
        .sort((a, b) => b.order - a.order)
        .map(({ announcement: a }) => ({
          id: a.id,
          kind: a.kind,
          title: a.title,
          subtitle: a.subtitle,
          link: a.link,
          publishedAt: a.publishedAt,
        }));
    },

    async adminAnnouncements() {
      if (!options.admin) return "not_admin";
      return [...announcements].sort((a, b) => b.order - a.order).map((a) => a.announcement);
    },

    async recordAnnouncement(id, what) {
      const found = announcements.find((a) => a.announcement.id === id && visible(a));
      if (found) found.announcement[what === "view" ? "views" : "clicks"] += 1;
    },

    async polls() {
      const weekAgo = now().getTime() - 7 * 86400000;
      return polls
        .filter((p) => Date.parse(p.poll.closesAt) > weekAgo)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(({ ballots, poll }) => {
          const myChoice = ballots.get(viewerId) ?? null;
          const readable =
            myChoice !== null || Date.parse(poll.closesAt) <= now().getTime() || options.admin;
          const votes = poll.options.map(
            (_o, i) => [...ballots.values()].filter((choice) => choice === i).length,
          );
          return { ...poll, myChoice, votes: readable ? votes : null };
        });
    },

    async adminPolls(closedLimit) {
      if (!options.admin) return "not_admin";
      const all = [...polls].sort((a, b) => b.createdAt - a.createdAt);
      const isClosed = (p: StoredPoll) => Date.parse(p.poll.closesAt) <= now().getTime();
      const lastClosed = all
        .filter(isClosed)
        .sort((a, b) => Date.parse(b.poll.closesAt) - Date.parse(a.poll.closesAt))
        .slice(0, closedLimit);
      return all
        .filter((p) => !isClosed(p) || lastClosed.includes(p))
        .map(({ ballots, poll }) => ({
          ...poll,
          myChoice: null,
          votes: poll.options.map(
            (_o, i) => [...ballots.values()].filter((choice) => choice === i).length,
          ),
        }));
    },

    async vote(pollId, choice) {
      const stored = polls.find((p) => p.poll.id === pollId);
      if (!stored) return "not_found";
      if (Date.parse(stored.poll.closesAt) <= now().getTime()) return "closed";
      if (choice < 0 || choice >= stored.poll.options.length) return "invalid";
      if (stored.ballots.has(viewerId)) return "already_voted";
      stored.ballots.set(viewerId, choice);
      return "voted";
    },

    async publishAnnouncement(announcement, notify, schedule) {
      if (!options.admin) return "not_admin";
      const id = `announcement-${++ids}`;
      if (notify) notified.push(id);
      announcements.push({
        announcement: {
          ...announcement,
          id,
          publishedAt: schedule?.publishAt ?? now().toISOString(),
          removeAt: schedule?.removeAt ?? null,
          notify,
          views: 0,
          clicks: 0,
        },
        order: ++order,
      });
      return id;
    },

    async removeAnnouncement(id) {
      if (!options.admin) return "not_admin";
      const index = announcements.findIndex((a) => a.announcement.id === id);
      if (index >= 0) announcements.splice(index, 1);
      return "removed";
    },

    async createPoll(poll, notify) {
      if (!options.admin) return "not_admin";
      const id = `poll-${++ids}`;
      if (notify) notified.push(id);
      polls.push({ poll: { ...poll, id }, createdAt: ++order, ballots: new Map() });
      return id;
    },

    async removePoll(id) {
      if (!options.admin) return "not_admin";
      const index = polls.findIndex((p) => p.poll.id === id);
      if (index >= 0) polls.splice(index, 1);
      return "removed";
    },
  });

  return { as, notified: () => [...notified] };
}
