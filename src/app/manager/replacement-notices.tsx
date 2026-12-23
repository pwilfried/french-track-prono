import Link from "next/link";

import type { ReplacementInvitation, ReplacementNotice } from "@/application/manager-replacement";
import { buttonVariants } from "@/components/ui/button";

import { messages } from "../messages.fr";
import { KeepTeamForm } from "./replacement-forms";

const text = messages.manager.replace;

/**
 * On the home page: the creator of a league wants the player replaced (#2263). The player reads
 * who would take the team and from when, and keeps it in one tap.
 */
export function ReplacementNotices({ notices }: { notices: ReplacementNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {notices.map((notice) => (
        <li key={notice.id}>
          <section
            aria-label={text.noticeTitle(notice.leagueName)}
            className="flex flex-col gap-3 rounded-card border-2 border-primary bg-card p-3.5"
          >
            <h2 className="font-bold [overflow-wrap:anywhere]">
              {text.noticeTitle(notice.leagueName)}
            </h2>
            <p className="text-sm [overflow-wrap:anywhere]">
              {text.noticeBody(notice.invitee.pseudo, messages.manager.when(notice.noticeUntil))}
            </p>
            <KeepTeamForm invitationId={notice.id} label={`${text.keep} : ${notice.leagueName}`} />
          </section>
        </li>
      ))}
    </ul>
  );
}

/**
 * On the home page: the invitations to take a Manager team (#2271), so that a player without
 * notifications sees them before they expire. Who hands the team over, the league and the
 * deadline; nothing of the team. Opens the invitation.
 */
export function ReplacementInvitationCards({
  invitations,
}: {
  invitations: ReplacementInvitation[];
}) {
  if (invitations.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {invitations.map((invitation) => {
        const received = text.received(invitation.leaving.pseudo, invitation.leagueName);
        const waiting =
          invitation.takesOverAt && new Date(invitation.takesOverAt) > new Date()
            ? invitation.takesOverAt
            : null;
        return (
          <li key={invitation.id}>
            <section
              aria-label={received}
              className="flex flex-col gap-3 rounded-card border-2 border-primary bg-card p-3.5"
            >
              <h2 className="font-bold [overflow-wrap:anywhere]">{received}</h2>
              <p className="text-sm [overflow-wrap:anywhere]">
                {waiting
                  ? text.invitationNotice(invitation.leaving.pseudo, messages.manager.when(waiting))
                  : text.answerBefore(messages.manager.when(invitation.expiresAt))}
              </p>
              <Link
                href={`/manager/invitations/${encodeURIComponent(invitation.id)}`}
                className={`${buttonVariants()} w-full`}
              >
                {text.see}
              </Link>
            </section>
          </li>
        );
      })}
    </ul>
  );
}
