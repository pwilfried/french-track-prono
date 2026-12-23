import type { ReplacementNotice } from "@/application/manager-replacement";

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
