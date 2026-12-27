import Link from "next/link";

import { listReplacementInvitations } from "@/application/manager-replacement";
import { BackHeader } from "@/components/game/back-header";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import {
  RelayHandover,
  ReplacementNumbersList,
  replacementRows,
} from "@/components/manager/relay-handover";

import { messages } from "../../../messages.fr";
import { readOr } from "../../../read-or";
import { getSessionOutfit, getSessionProfiles } from "../../../session";
import { managerPorts, replacementPorts } from "../../data";
import { AnswerReplacementForm } from "../../replacement-forms";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../../suspension";

const text = messages.manager.replace;

/**
 * An invitation to take a Manager team (#1984, board 07): who hands it over, in which league, and
 * the place, the points, the size of the team and the matchdays left. Never the athletes nor the
 * lineup: the database gives them only once the invitee accepted.
 */
async function ReplacementInvitationPage({ params }: { params: Promise<{ invitation: string }> }) {
  const { invitation: id } = await params;
  const ports = await managerPorts(`/manager/invitations/${encodeURIComponent(id)}`);
  const invitations = await readOr(
    "manager replacement invitations",
    listReplacementInvitations(await replacementPorts()).execute(),
    [],
  );
  const invitation = invitations.find((i) => i.id === id);
  // The creator invited: the player replaced may refuse until then (#2263).
  const waiting =
    invitation?.takesOverAt && new Date(invitation.takesOverAt) > new Date()
      ? invitation.takesOverAt
      : null;
  // The signed-in player is the invitee: the right side of the relay is theirs.
  const me = await (await getSessionProfiles()).find(ports.userId).catch(() => null);
  const myOutfit = me ? await getSessionOutfit(me) : DEFAULT_OUTFIT;
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader
          href="/manager"
          label={messages.manager.back}
          title={invitation ? text.invitationTitle(invitation.leaving.pseudo) : text.title}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        <SuspensionBanner />
        {invitation ? (
          <>
            <RelayHandover
              from={{ name: invitation.leaving.pseudo, outfit: invitation.leaving.outfit }}
              to={{ name: text.you, outfit: myOutfit }}
            />
            <p className="text-base">{text.invitationIntro(invitation.leagueName)}</p>
            {invitation.leavingIsOwner && (
              <p className="text-base font-semibold">{text.invitationOwner}</p>
            )}
            <ReplacementNumbersList rows={replacementRows(invitation.numbers, false)} />
            {waiting && (
              <p className="text-base font-semibold">
                {text.invitationNotice(invitation.leaving.pseudo, messages.manager.when(waiting))}
              </p>
            )}
            <p className="text-game-ink-soft">
              {text.invitationHidden(messages.manager.when(invitation.expiresAt))}
            </p>
            <AnswerReplacementForm invitationId={invitation.id} canTake={!waiting} />
          </>
        ) : (
          <>
            <p
              role="status"
              className="rounded-card bg-game-card p-4 font-semibold ring-1 ring-game-line"
            >
              {text.gone}
            </p>
            <Link href="/manager" className={GAME_OUTLINE_BUTTON}>
              {messages.manager.back}
            </Link>
          </>
        )}
      </div>
    </main>
  );
}

export default withSuspension(ReplacementInvitationPage);
