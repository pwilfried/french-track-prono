import type { ErrorCode } from "@/application/errors";
import type { MyDraftView } from "@/application/manager-drafts";
import { messages } from "@/app/messages.fr";
import { ChipStatus } from "@/components/ui/chip-status";
import { SECTION_TITLE } from "@/components/game/section-title";
import { Lock } from "@/components/game/icons";

import { BidForm } from "./bid-form";
import { ValidateDraftForm } from "./validate-draft-form";

const text = messages.catalogue;

/**
 * The player's draft of bids (#1167). Before the mercato opens: « ton brouillon est gardé », its
 * lines and what they reserve; the catalogue cards change them. During round 1: each line can be
 * changed or withdrawn here, then « Valider mon brouillon » makes them the bids of round 1.
 */
export function DraftPanel({
  leagueId,
  draft,
  budget,
  stage,
}: {
  leagueId: string;
  draft: MyDraftView;
  /** The credits the draft may reserve: the budget less what the athletes won cost. */
  budget: number;
  stage: "before" | "round1";
}) {
  const left = budget - draft.reserved;
  return (
    <section
      aria-labelledby="my-draft"
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="my-draft" className={SECTION_TITLE}>
          {text.draft.title}
        </h2>
        <ChipStatus>{draft.lines.length}</ChipStatus>
      </div>
      {stage === "before" ? (
        <>
          <p className="rounded-xl bg-muted p-3 text-sm font-semibold">{text.draft.notOpen}</p>
          <p className="text-sm text-muted-foreground">{text.draft.notOpenHint}</p>
        </>
      ) : (
        <p className="text-sm font-semibold">{text.draft.ready}</p>
      )}
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <div className="flex items-center gap-1.5">
          <dt className="text-muted-foreground">{text.draft.reserved}</dt>
          <dd className="font-game font-bold tabular-nums">{text.price(draft.reserved)}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="text-muted-foreground">{text.left}</dt>
          <dd className="font-game font-bold tabular-nums">{text.price(left)}</dd>
        </div>
      </dl>
      {draft.lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{text.draft.empty}</p>
      ) : (
        <ul aria-labelledby="my-draft" className="flex flex-col divide-y divide-border text-sm">
          {draft.lines.map((line) => (
            <li key={line.athleteId} className="flex flex-col gap-2 py-2">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 break-words font-semibold">{line.name}</span>
                <span className="shrink-0 font-game font-bold tabular-nums">
                  {text.price(line.amount)}
                </span>
              </div>
              {stage === "round1" && (
                <BidForm
                  leagueId={leagueId}
                  athleteId={line.athleteId}
                  name={line.name}
                  price={line.price}
                  current={line.amount}
                  credits={left + line.amount}
                  draft
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="flex gap-2 text-xs text-muted-foreground">
        <Lock />
        {text.draft.secret}
      </p>
      {stage === "round1" && draft.lines.length > 0 && <ValidateDraftForm leagueId={leagueId} />}
    </section>
  );
}

/**
 * Once the draft is validated (#1167): it says so, then names the lines set aside and why, where
 * the player is, on top of the catalogue.
 */
export function DraftValidated({
  setAside,
}: {
  setAside: { athleteId: string; name: string; code: ErrorCode }[];
}) {
  return (
    <section
      role="status"
      aria-labelledby="draft-validated"
      className="flex flex-col gap-2 rounded-card bg-success/15 p-4 text-sm"
    >
      <h2 id="draft-validated" className="font-semibold text-success-text">
        {text.draft.validated}
      </h2>
      {setAside.length > 0 && (
        <>
          <h3 className="font-bold">{text.draft.setAsideTitle}</h3>
          <ul className="flex flex-col gap-1">
            {setAside.map((line) => (
              <li key={line.athleteId} className="break-words">
                {text.draft.setAside(line.name, messages.errors[line.code])}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
