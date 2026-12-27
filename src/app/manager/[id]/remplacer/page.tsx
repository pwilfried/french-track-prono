import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  REPLACEMENT_QUERY_MIN,
  getReplacementPlace,
  searchReplacement,
  type ReplacementCandidate,
  type ReplacementPlace,
} from "@/application/manager-replacement";
import { Field } from "@/components/account/field";
import { SubmitButton } from "@/components/account/submit-button";
import { BackHeader } from "@/components/game/back-header";
import { Bib } from "@/components/game/bib";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import {
  hoursLeft,
  RelayHandover,
  ReplacementNumbersList,
  replacementRows,
} from "@/components/manager/relay-handover";

import { messages } from "../../../messages.fr";
import { managerPorts, replacementPorts } from "../../data";
import { CancelReplacementForm, InviteReplacementForm } from "../../replacement-forms";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../../suspension";

const text = messages.manager.replace;

type Query = {
  joueur?: string;
  q?: string;
  choisi?: string;
  envoyee?: string;
  annulee?: string;
  retour?: string;
};

const one = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * Replacing a participant of a Manager league once its mercato is open (#1984, boards 04 to 06):
 * look a player up by pseudo, check and send the invitation, then wait for the answer (48 hours),
 * with « Annuler l'invitation ». The player who goes opens it from the league; the creator of the
 * league or the admin opens it for an inactive player (`?joueur=`). The database checks the right.
 */
async function ReplacePlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Query>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const leavingParam = one(query.joueur);
  const ports = await managerPorts(
    `/manager/${id}/remplacer${leavingParam ? `?joueur=${encodeURIComponent(leavingParam)}` : ""}`,
  );
  const leavingId = leavingParam || ports.userId;
  const replacements = await replacementPorts();
  let place: ReplacementPlace;
  try {
    place = await getReplacementPlace(replacements).execute({ leagueId: id, leavingId });
  } catch (error) {
    if (error instanceof UseCaseError) notFound();
    throw error;
  }

  const own = leavingId === ports.userId;
  const fromAdmin = one(query.retour) === "admin";
  const back = fromAdmin ? "/admin/ligues" : `/manager/${id}`;
  const here = (extra: Record<string, string>) => {
    const search = new URLSearchParams({
      ...(own ? {} : { joueur: leavingId }),
      ...(fromAdmin ? { retour: "admin" } : {}),
      ...extra,
    }).toString();
    return `/manager/${id}/remplacer${search ? `?${search}` : ""}`;
  };
  const leavingName = own ? text.you : place.leaving.pseudo;
  const header = (title: string, href = back, label = place.leagueName) => (
    <div className="mx-auto w-full max-w-md px-4 pt-3">
      <BackHeader href={href} label={label} title={title} />
    </div>
  );
  const notice = (message: string) => (
    <p
      role="status"
      className="rounded-card bg-game-card p-4 text-sm font-semibold ring-1 ring-game-line"
    >
      {message}
    </p>
  );

  // Before the mercato one leaves instead (#1983).
  if (!place.mercatoOpen) {
    return (
      <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
        {header(own ? text.title : text.titleOther(place.leaving.pseudo))}
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6">
          {notice(text.notOpen)}
          <Link href={back} className={GAME_OUTLINE_BUTTON}>
            {place.leagueName}
          </Link>
        </div>
      </main>
    );
  }

  // Board 06: the invitation waits for its answer.
  if (place.pending) {
    const hours = hoursLeft(place.pending.expiresAt, new Date());
    return (
      <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
        {header(text.pendingTitle)}
        <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
          {query.envoyee !== undefined && notice(text.sent)}
          <RelayHandover
            from={{ name: leavingName, bib: place.leaving.outfit }}
            to={{ name: place.pending.invitee.pseudo, bib: place.pending.invitee.outfit }}
          />
          <p className="text-base">
            {own
              ? text.pendingLeft(place.pending.invitee.pseudo, hours)
              : place.pending.takesOverAt
                ? text.pendingNotice(
                    place.pending.invitee.pseudo,
                    place.leaving.pseudo,
                    messages.manager.when(place.pending.takesOverAt),
                  )
                : text.pendingLeftOther(place.pending.invitee.pseudo, hours, place.leaving.pseudo)}
          </p>
          <CancelReplacementForm
            leagueId={id}
            leavingId={leavingId}
            invitationId={place.pending.id}
          />
        </div>
      </main>
    );
  }

  const chosen = one(query.choisi).trim();
  const typed = one(query.q).trim();
  let found: ReplacementCandidate[] = [];
  let refused: ErrorCode | null = null;
  try {
    found = await searchReplacement(replacements).execute({
      leagueId: id,
      leavingId,
      query: chosen || typed,
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    refused = error.code;
  }

  // Board 05: check and send the invitation.
  const invitee = chosen
    ? found.find((p) => !p.member && p.pseudo.toLowerCase() === chosen.toLowerCase())
    : undefined;
  if (invitee) {
    return (
      <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
        {header(text.confirmTitle(invitee.pseudo), here({ q: chosen }), text.backToSearch)}
        <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
          <SuspensionBanner />
          <RelayHandover
            from={{ name: leavingName, bib: place.leaving.outfit }}
            to={{ name: invitee.pseudo, bib: invitee.outfit }}
          />
          <ReplacementNumbersList rows={replacementRows(place.numbers, own)} />
          <p className="text-base">{own ? text.wait : text.waitOther(place.leaving.pseudo)}</p>
          {place.leavingIsOwner && (
            <p className="text-base font-semibold">
              {own ? text.ownerToo : text.ownerTooOther(place.leaving.pseudo)}
            </p>
          )}
          <InviteReplacementForm leagueId={id} leavingId={leavingId} pseudo={invitee.pseudo} />
        </div>
      </main>
    );
  }

  // Board 04: look a player up by pseudo.
  const shown = typed || chosen;
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      {header(own ? text.title : text.titleOther(place.leaving.pseudo))}
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6">
        {query.annulee !== undefined && notice(text.cancelled)}
        <p className="text-game-ink-soft">
          {own ? text.intro : text.introOther(place.leaving.pseudo)}
        </p>
        <form action={`/manager/${id}/remplacer`} className="flex flex-col gap-3">
          {!own && <input type="hidden" name="joueur" value={leavingId} />}
          {fromAdmin && <input type="hidden" name="retour" value="admin" />}
          <Field
            id="q"
            name="q"
            type="search"
            label={text.searchLabel}
            hint={text.searchHint}
            defaultValue={shown}
            minLength={REPLACEMENT_QUERY_MIN}
            maxLength={24}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            error={refused ? messages.errors[refused] : undefined}
          />
          <SubmitButton pendingLabel={text.searching} variant="game" navigates>
            {text.search}
          </SubmitButton>
        </form>
        {shown.length >= REPLACEMENT_QUERY_MIN &&
          !refused &&
          (found.length === 0 ? (
            <p role="status" className="text-sm text-game-ink-soft">
              {text.none}
            </p>
          ) : (
            <ul
              aria-label={text.results}
              className="flex flex-col rounded-card bg-game-card ring-1 ring-game-line"
            >
              {found.map((p) => (
                <li
                  key={p.pseudo}
                  className="flex min-h-16 items-center gap-3 border-b border-game-line px-3.5 py-2 last:border-b-0"
                >
                  <Bib number={String(p.outfit.number)} band={p.outfit.color} size="sm" />
                  <span className="min-w-0 flex-1 break-words font-semibold">{p.pseudo}</span>
                  {p.member ? (
                    <span className="text-sm text-game-ink-soft">{text.member}</span>
                  ) : (
                    <Link
                      href={here({ choisi: p.pseudo })}
                      aria-label={text.chooseFor(p.pseudo)}
                      className="inline-flex min-h-11 items-center rounded-xl bg-game-cream px-4 font-extrabold text-game-night focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
                    >
                      {text.choose}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </div>
    </main>
  );
}

export default withSuspension(ReplacePlayerPage);
