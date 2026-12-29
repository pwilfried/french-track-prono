import { dismissClubNoticeAction } from "@/app/club-notice-actions";
import { messages } from "@/app/messages.fr";
import type { ClubNotice } from "@/application/club-notices";
import { SafeForm } from "@/components/account/safe-form";
import { SubmitButton } from "@/components/account/submit-button";
import { Check, Info } from "@/components/game/icons";

const text = messages.clubNotices;

/**
 * What the admin did to the player's club (#372) or pseudo (#1213), or a Manager league deleted by
 * its creator (#1985), shown until the player closes it.
 */
export function ClubNotices({ notices }: { notices: ClubNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {notices.map((notice) => (
        <li
          key={notice.id}
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-card p-3.5"
        >
          {notice.kind === "removed" ||
          notice.kind === "pseudo_renamed" ||
          notice.kind === "manager_league_deleted" ? (
            <Info aria-hidden="true" className="size-6 shrink-0" />
          ) : (
            <Check aria-hidden="true" className="size-6 shrink-0 text-primary" />
          )}
          <p className="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">
            {notice.kind === "validated"
              ? text.validated(notice.clubName)
              : notice.kind === "renamed"
                ? text.renamed(notice.clubName, notice.newName ?? "")
                : notice.kind === "merged"
                  ? text.merged(notice.clubName, notice.newName ?? "")
                  : notice.kind === "pseudo_renamed"
                    ? text.pseudoRenamed(notice.newName ?? "")
                    : notice.kind === "manager_league_deleted"
                      ? text.managerLeagueDeleted(notice.clubName)
                      : text.removed(notice.clubName)}
          </p>
          <SafeForm action={dismissClubNoticeAction} className="contents">
            <input type="hidden" name="id" value={notice.id} />
            <SubmitButton
              pendingLabel={text.dismissing}
              variant="outline"
              className="border-2 px-4 text-sm font-bold"
            >
              {text.dismiss}
            </SubmitButton>
          </SafeForm>
        </li>
      ))}
    </ul>
  );
}
