import Link from "next/link";

import type { ReplacementPlace } from "@/application/manager-replacement";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { SECTION_TITLE } from "@/components/game/section-title";
import { hoursLeft, RelayHandover } from "@/components/manager/relay-handover";

import { messages } from "../messages.fr";
import { CancelReplacementForm, KeepTeamForm } from "./replacement-forms";

const text = messages.manager.replace;

/**
 * The bottom of a league whose mercato is open (#1984): « Me faire remplacer » with why one no
 * longer leaves (board 03), or the invitation waiting for its answer, with « Annuler » (board 06).
 * Without the place (not read), the link stays: the page behind it says what is wrong.
 */
export function ReplacementBlock({
  leagueId,
  userId,
  place,
  now,
}: {
  leagueId: string;
  userId: string;
  place: ReplacementPlace | null;
  now: Date;
}) {
  const pending = place?.pending;
  // The creator wants the player replaced (#2263): the player keeps the team in one tap.
  if (place && pending?.takesOverAt) {
    return (
      <section aria-labelledby="replacement" className="flex flex-col gap-3">
        <h2 id="replacement" className={SECTION_TITLE}>
          {text.noticeTitle(place.leagueName)}
        </h2>
        <p className="text-base">
          {text.noticeBody(pending.invitee.pseudo, messages.manager.when(pending.takesOverAt))}
        </p>
        <KeepTeamForm invitationId={pending.id} label={text.keep} />
      </section>
    );
  }
  if (place && pending) {
    const hours = hoursLeft(pending.expiresAt, now);
    return (
      <section aria-labelledby="replacement" className="flex flex-col gap-3">
        <h2 id="replacement" className={SECTION_TITLE}>
          {text.pendingTitle}
        </h2>
        <RelayHandover
          from={{ name: text.you, outfit: place.leaving.outfit }}
          to={{ name: pending.invitee.pseudo, outfit: pending.invitee.outfit }}
        />
        <p className="text-base">{text.pendingLeft(pending.invitee.pseudo, hours)}</p>
        <CancelReplacementForm leagueId={leagueId} leavingId={userId} invitationId={pending.id} />
      </section>
    );
  }
  return (
    <section aria-label={text.button} className="flex flex-col gap-2">
      <p className="text-sm text-game-ink-soft">{messages.manager.leave.locked}</p>
      <Link href={`/manager/${leagueId}/remplacer`} className={GAME_OUTLINE_BUTTON}>
        {text.button}
      </Link>
    </section>
  );
}
