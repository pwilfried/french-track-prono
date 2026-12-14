"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { FamilyMark } from "@/components/manager/manager-jokers";
import { ChevronRight, Swap } from "@/components/game/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { buttonVariants } from "@/components/ui/button";
import type { DisciplineFamily } from "@/domain/discipline";
import { expressTransferCheck } from "@/domain/manager-jokers";
import { managerFamilyOf, type ManagerSex, type TeamQuota } from "@/domain/manager-rules";
import { cn } from "@/lib/utils";

const text = messages.expressTransfer;

/** An athlete of the panel: one of the team (`price` paid) or a free one (`price` asked). */
export type TransferCandidate = {
  athleteId: string;
  name: string;
  sex: ManagerSex;
  family: DisciplineFamily;
  price: number;
};

export type ExpressTransferPanelProps = {
  /** The team now, with what was paid for each athlete. */
  team: TransferCandidate[];
  /** The athletes still free in the league, with their price. */
  free: TransferCandidate[];
  rules: { budget: number; minTeamSize: number; quotas: TeamQuota[] };
  /** Possible now: the mercato over, no head-to-head running. */
  open: boolean;
  /** The card already played this season, if so: who came in, who left. */
  used?: { inName: string; outName: string } | null;
  sign: (outId: string, inId: string) => Promise<{ error?: ErrorCode }>;
};

/** An athlete to choose: a chip of at least 44 px, pressed when chosen. */
function Pick({
  label,
  family = null,
  on,
  disabled,
  onPick,
}: {
  label: string;
  family?: DisciplineFamily | null;
  on: boolean;
  disabled?: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onPick}
      className={cn(
        "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border-2 px-3 text-left text-sm font-semibold break-words disabled:opacity-50",
        on
          ? "border-white bg-white text-[var(--nuit)]"
          : "border-white/40 bg-transparent text-current",
      )}
    >
      <FamilyMark family={family ? managerFamilyOf(family) : null} />
      <span className="min-w-0">{label}</span>
    </button>
  );
}

/**
 * « Transfert express » on the team page (#1249), mock-up « Nouveaux jokers » (screen 4): a night
 * blue panel; the athlete let go (dark red, the price paid given back) and the free athlete signed
 * (dark green, their price), side by side; the budget after; « Signer » or « Pas maintenant ».
 * Only athletes of the same Manager family can come in; those that break the budget or the quotas
 * are greyed. The database checks everything again when signing.
 */
export function ExpressTransferPanel({
  team,
  free,
  rules,
  open,
  used,
  sign,
}: ExpressTransferPanelProps) {
  const [outId, setOutId] = useState<string | null>(null);
  const [inId, setInId] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [signed, setSigned] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const out = team.find((a) => a.athleteId === outId) ?? null;
  const incoming = free.find((a) => a.athleteId === inId) ?? null;
  const candidates = out
    ? free
        .filter((a) => managerFamilyOf(a.family) === managerFamilyOf(out.family))
        .sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, "fr"))
    : [];
  const check = (a: TransferCandidate) => expressTransferCheck(rules, team, out!.athleteId, a);
  const preview = out && incoming ? check(incoming) : null;

  const reset = () => {
    setOutId(null);
    setInId(null);
    setError(null);
  };

  return (
    <section
      aria-labelledby="express-transfer"
      className="hero flex flex-col gap-3 rounded-card p-4"
    >
      <div>
        <h2 id="express-transfer" className="font-game text-lg font-black uppercase break-words">
          {text.title}
        </h2>
        <p className="text-sm opacity-90">{text.hint}</p>
      </div>

      {signed ? (
        <p role="status" className="font-bold break-words">
          {text.done(signed)}
        </p>
      ) : used ? (
        <p role="status" className="font-bold break-words">
          {text.used(used.inName, used.outName)}
        </p>
      ) : !open ? (
        <p className="text-sm font-semibold">{text.closed}</p>
      ) : (
        <>
          <p className="text-sm font-bold">{text.pickOut}</p>
          <div role="group" aria-label={text.pickOut} className="flex flex-wrap gap-2">
            {team.map((a) => (
              <Pick
                key={a.athleteId}
                label={a.name}
                family={a.family}
                on={a.athleteId === outId}
                disabled={pending}
                onPick={() => {
                  setOutId(a.athleteId);
                  setInId(null);
                  setError(null);
                }}
              />
            ))}
          </div>

          <p className="text-sm font-bold">{text.pickIn}</p>
          {!out ? (
            <p className="text-sm opacity-90">{text.pickOutFirst}</p>
          ) : candidates.length === 0 ? (
            <p className="text-sm opacity-90">{text.noneFree}</p>
          ) : (
            <div
              role="group"
              aria-label={text.pickIn}
              className="flex max-h-64 flex-wrap gap-2 overflow-y-auto"
            >
              {candidates.map((a) => (
                <Pick
                  key={a.athleteId}
                  label={text.free(a.name, a.price)}
                  on={a.athleteId === inId}
                  disabled={pending || check(a).problem !== null}
                  onPick={() => {
                    setInId(a.athleteId);
                    setError(null);
                  }}
                />
              ))}
            </div>
          )}

          {out && incoming && preview && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-game-alert-text bg-game-alert-text/15 p-3">
                  <span className="text-sm font-bold break-words">{text.out(out.name)}</span>
                  <span className="font-game text-sm font-black tabular-nums">
                    {text.outGain(out.price)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-game-win-text bg-game-win-text/15 p-3">
                  <span className="text-sm font-bold break-words">{text.in(incoming.name)}</span>
                  <span className="font-game text-sm font-black tabular-nums">
                    {text.inCost(incoming.price)}
                  </span>
                </div>
              </div>
              <p className="text-sm font-semibold">
                {text.after(preview.budgetAfter, rules.budget, preview.problem === null)}
              </p>
            </>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || !preview || preview.problem !== null}
              onClick={() => {
                setError(null);
                startTransition(async () => {
                  const result = await sign(out!.athleteId, incoming!.athleteId);
                  if (result.error) setError(result.error);
                  else setSigned(incoming!.name);
                });
              }}
              className={buttonVariants()}
            >
              {pending ? text.signing : text.sign}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={reset}
              className={buttonVariants({
                variant: "outline",
                className: "border-white/60 text-current hover:bg-white/10",
              })}
            >
              {text.later}
            </button>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-white/90 p-2 text-sm font-semibold text-accent-text"
            >
              {messages.errors[error]}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/**
 * « Transfert express » on the team page, folded (#1440): one outlined row, then the whole path
 * (who goes, who signs, « Signer » or « Pas maintenant ») in a sheet over the page.
 */
export function ExpressTransferRow(props: ExpressTransferPanelProps) {
  const [open, setOpen] = useState(false);
  const [signed, setSigned] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-16 w-full items-center gap-3 rounded-card border-2 border-game-gold px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
      >
        <Swap className="size-6 shrink-0 text-game-gold" />
        <span className="min-w-0 flex-1">
          <span className="block font-game text-base font-black uppercase break-words">
            {text.rowTitle}
          </span>
          <span className="block text-sm text-muted-foreground break-words">
            {props.used ? text.rowUsed : text.rowHint}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0" />
      </button>
      {/* The sheet closes once signed: the confirmation stays where the player is, on the page. */}
      {/* « signed » first: the page is revalidated after signing and then also passes `used`. */}
      {(signed || props.used) && (
        <p role="status" className="font-bold break-words">
          {signed ? text.done(signed) : text.used(props.used!.inName, props.used!.outName)}
        </p>
      )}
      <BottomSheet open={open} onClose={() => setOpen(false)} title={text.sheetTitle}>
        {/* Once signed, only the page shows the confirmation: one status, not two. */}
        {!signed && (
          <ExpressTransferPanel
            {...props}
            sign={async (outId, inId) => {
              const result = await props.sign(outId, inId);
              if (!result.error) {
                setSigned(props.free.find((a) => a.athleteId === inId)?.name ?? "");
                setOpen(false);
              }
              return result;
            }}
          />
        )}
      </BottomSheet>
    </>
  );
}
