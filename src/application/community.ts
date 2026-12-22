import {
  checkAnnouncement,
  checkPoll,
  announcementStatus,
  checkSchedule,
  communityMoments,
  pollPhase,
  type AdminAnnouncement,
  type Announcement,
  type AnnouncementInput,
  type AnnouncementSchedule,
  type CommunityMoment,
  type Poll,
  type PollInput,
} from "@/domain/community";
import { challengeMoments, type ChallengeMoment } from "@/domain/frenchtrack";

import { UseCaseError } from "./errors";
import type { FrenchTrackRepository } from "./frenchtrack";
import type { LeagueMomentRepository } from "./league-moments";

/** Why a vote is refused; anything else is « voted ». */
export type VoteOutcome = "voted" | "already_voted" | "closed" | "not_found" | "invalid";

/**
 * Port: the FrenchTrack announcements and the polls (#673). Real adapter = Supabase (the admin
 * publishes, a player reads and votes), fake = in memory.
 */
export interface CommunityRepository {
  /** The announcements online now (published, not removed), latest first. */
  announcements(): Promise<Announcement[]>;
  /** Scheduled, online and ended announcements with their counters. Admin only. */
  adminAnnouncements(): Promise<AdminAnnouncement[] | "not_admin">;
  /** A player saw / opened an announcement: one more in its aggregated counter, nobody named. */
  recordAnnouncement(id: string, what: "view" | "click"): Promise<void>;
  /** The open polls and those closed lately, latest first; the votes only once readable. */
  polls(): Promise<Poll[]>;
  vote(pollId: string, choice: number): Promise<VoteOutcome>;
  /** Every poll, open ones first-come and the last closed ones, with their votes. Admin only. */
  adminPolls(closedLimit: number): Promise<Poll[] | "not_admin">;
  /**
   * Admin only; returns the id. With `notify`, the players who kept the « FrenchTrack » family on
   * get one push notification (sent by the cron, once per announcement, #1216).
   */
  publishAnnouncement(
    announcement: AnnouncementInput,
    notify: boolean,
    schedule?: AnnouncementSchedule,
  ): Promise<string | "not_admin">;
  removeAnnouncement(id: string): Promise<"removed" | "not_admin">;
  /** Admin only; returns the id. `notify` as for an announcement. */
  createPoll(poll: PollInput, notify: boolean): Promise<string | "not_admin">;
  removePoll(id: string): Promise<"removed" | "not_admin">;
}

export type Community = {
  moments: CommunityMoment[];
  /** « Battez FrenchTrack »: the computed challenges of the season, latest computed first. */
  challenges: ChallengeMoment[];
  announcements: Announcement[];
  polls: Poll[];
};

/**
 * The « Dans ma communauté » block: the latest moments of all my leagues in one list, latest
 * first, each with the name of its league; the « Battez FrenchTrack » challenges of the season
 * once computed (#877); the announcements and the polls.
 */
export function getCommunity(ports: {
  moments: Pick<LeagueMomentRepository, "feed">;
  community: CommunityRepository;
  frenchTrack: Pick<FrenchTrackRepository, "challenges">;
}) {
  return {
    async execute(input: {
      leagues: { id: string; name: string }[];
      momentLimit: number;
      /** The season of the challenges (athletics season, #1225). */
      year: number;
    }): Promise<Community> {
      const [feeds, challenges, announcements, polls] = await Promise.all([
        Promise.all(
          input.leagues.map(async (league) => ({
            league,
            moments: await ports.moments.feed(league.id),
          })),
        ),
        ports.frenchTrack.challenges(input.year),
        ports.community.announcements(),
        ports.community.polls(),
      ]);
      return {
        moments: communityMoments(feeds, input.momentLimit),
        challenges: challengeMoments(challenges, input.momentLimit),
        announcements,
        polls,
      };
    },
  };
}

const VOTE_ERRORS = {
  already_voted: "POLL_ALREADY_VOTED",
  closed: "POLL_CLOSED",
  not_found: "POLL_NOT_FOUND",
  invalid: "POLL_INVALID",
} as const;

/** The signed-in player votes once, for one answer of an open poll. */
export function voteInPoll(ports: { community: CommunityRepository }) {
  return {
    async execute(input: { pollId: string; choice: number }): Promise<void> {
      if (!Number.isInteger(input.choice) || input.choice < 0) {
        throw new UseCaseError("POLL_INVALID");
      }
      const outcome = await ports.community.vote(input.pollId, input.choice);
      if (outcome !== "voted") throw new UseCaseError(VOTE_ERRORS[outcome]);
    },
  };
}

/** The admin publishes an announcement: a kind, a short title and subtitle, a link. */
export function publishAnnouncement(ports: { community: CommunityRepository; now?: () => Date }) {
  const now = ports.now ?? (() => new Date());
  return {
    async execute(input: {
      kind: string;
      title: string;
      subtitle: string;
      link: string;
      /** « Prévenir les joueurs »: off unless ticked. */
      notify?: boolean;
      /** ISO 8601 instants; empty: publish now / remove by hand. */
      publishAt?: string;
      removeAt?: string;
    }): Promise<string> {
      const announcement = checkAnnouncement(input);
      if (announcement === "ANNOUNCEMENT_INVALID") throw new UseCaseError(announcement);
      const schedule = checkSchedule(
        { publishAt: input.publishAt ?? "", removeAt: input.removeAt ?? "" },
        now(),
      );
      if (schedule === "ANNOUNCEMENT_INVALID") throw new UseCaseError(schedule);
      const id = await ports.community.publishAnnouncement(
        announcement,
        input.notify === true,
        schedule,
      );
      if (id === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return id;
    },
  };
}

/** The admin creates a poll: a question, 2 to 4 answers, a closing date to come. */
export function createPoll(ports: { community: CommunityRepository; now?: () => Date }) {
  const now = ports.now ?? (() => new Date());
  return {
    async execute(input: PollInput & { notify?: boolean }): Promise<string> {
      const poll = checkPoll(input, now());
      if (poll === "POLL_INVALID") throw new UseCaseError(poll);
      const id = await ports.community.createPoll(poll, input.notify === true);
      if (id === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return id;
    },
  };
}

/** How many closed polls the back-office keeps in « Terminés ». */
export const CLOSED_POLLS_SHOWN = 10;

/** The polls of the back-office with the share of each answer: the open ones, then the last closed. */
export function listPollResults(ports: { community: CommunityRepository; now?: () => Date }) {
  const now = ports.now ?? (() => new Date());
  return {
    async execute(): Promise<{ open: Poll[]; closed: Poll[] }> {
      const polls = await ports.community.adminPolls(CLOSED_POLLS_SHOWN);
      if (polls === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const closed = polls.filter((p) => pollPhase(p, now()) === "closed");
      return {
        open: polls.filter((p) => !closed.includes(p)),
        closed: closed
          .sort((a, b) => Date.parse(b.closesAt) - Date.parse(a.closesAt))
          .slice(0, CLOSED_POLLS_SHOWN),
      };
    },
  };
}

/** The admin removes an announcement: it disappears for everybody. */
export function removeAnnouncement(ports: { community: CommunityRepository }) {
  return {
    async execute(input: { id: string }): Promise<void> {
      if ((await ports.community.removeAnnouncement(input.id)) === "not_admin") {
        throw new UseCaseError("NOT_ADMIN");
      }
    },
  };
}

/** The admin removes a poll, its votes with it. */
export function removePoll(ports: { community: CommunityRepository }) {
  return {
    async execute(input: { id: string }): Promise<void> {
      if ((await ports.community.removePoll(input.id)) === "not_admin") {
        throw new UseCaseError("NOT_ADMIN");
      }
    },
  };
}

/** The announcements of the back-office: scheduled, online (with views and clicks), ended. */
export function listAnnouncements(ports: { community: CommunityRepository; now?: () => Date }) {
  const now = ports.now ?? (() => new Date());
  return {
    async execute(): Promise<{
      scheduled: AdminAnnouncement[];
      online: AdminAnnouncement[];
    }> {
      const all = await ports.community.adminAnnouncements();
      if (all === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const status = (a: AdminAnnouncement) => announcementStatus(a, now());
      const byDate = (a: AdminAnnouncement, b: AdminAnnouncement) =>
        Date.parse(a.publishedAt) - Date.parse(b.publishedAt);
      return {
        scheduled: all.filter((a) => status(a) === "scheduled").sort(byDate),
        online: all.filter((a) => status(a) === "online").sort((a, b) => byDate(b, a)),
      };
    },
  };
}

/** A player saw an announcement on their home, or opened its link. */
export function recordAnnouncementUse(ports: { community: CommunityRepository }) {
  return {
    async execute(input: { id: string; what: "view" | "click" }): Promise<void> {
      await ports.community.recordAnnouncement(input.id, input.what);
    },
  };
}
