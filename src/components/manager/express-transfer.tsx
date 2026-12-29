"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { ChevronRight, Swap } from "@/components/game/icons";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { Singlet } from "@/components/game/singlet";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { DisciplineFamily } from "@/domain/discipline";
import { expressTransferCheck, type TransferProblem } from "@/domain/manager-jokers";
import { managerFamilyOf, type ManagerSex, type TeamQuota } from "@/domain/manager-rules";
import { cn } from "@/lib/utils";
import { sendSafely } from "@/lib/safe-action";

const text = messages.expressTransfer;

/** An athlete of the panel: one of the team (`price` paid) or a free one (`price` asked). */
export type TransferCandidate = {
  athleteId: string;
  name: string;
  sex: ManagerSex;
  family: DisciplineFamily;
  price: number;
  /** IOC code, for the singlet. */
  countryCode?: string | null;
  /** The main event, under the name. */
  discipline?: string;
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
  /** « Voir mon équipe » once signed. */
  onClose?: () => void;
};

/** One athlete to choose: singlet, name, event and country, price; at least 56 px high. */
function AthleteRow({
  athlete,
  on,
  disabled,
  note,
  onPick,
}: {
  athlete: TransferCandidate;
  on: boolean;
  disabled?: boolean;
  note?: string | null;
  onPick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={on}
        disabled={disabled}
        onClick={onPick}
        className={cn(
          "flex min-h-14 w-full items-center gap-3 rounded-xl border-2 py-1.5 pr-3 pl-2 text-left focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
          on ? "border-game-gold bg-game-card" : "border-game-edge bg-game-card",
          disabled && "opacity-60",
        )}
      >
        <Singlet country={athlete.countryCode ?? null} size={34} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-bold">{athlete.name}</span>
          <span className="truncate text-sm text-game-ink-soft">
            {text.athleteLine(athlete.discipline ?? "", athlete.countryCode ?? "")}
            {note ? ` (${note})` : ""}
          </span>
        </span>
        <span className="font-game text-xl font-black tabular-nums text-game-gold-text">
          {athlete.price}
        </span>
      </button>
    </li>
  );
}

/** One of the two boxes always on top: what is let go, what is signed; the active one is gold. */
function Slot({
  label,
  value,
  active,
  disabled,
  onClick,
}: {
  label: string;
  value: string | null;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-16 min-w-0 flex-col justify-center rounded-xl border-2 bg-game-card px-2.5 py-2 text-left focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
        active ? "border-game-gold" : "border-game-edge",
      )}
    >
      <span className="text-xs font-semibold text-game-ink-soft">{label}</span>
      <span className={cn("truncate text-sm font-extrabold", !value && "text-game-ink-soft")}>
        {value ?? text.slotEmpty}
      </span>
    </button>
  );
}

/**
 * « Transfert express » in its sheet (#1249, #1844), game direction: two boxes always on top
 * (« 1. tu libères », « 2. tu signes »), the team then the free athletes of the same Manager family
 * as lines with a singlet, and a bar fixed at the bottom with the red « Signer le transfert ».
 * Those that break the budget or the quotas are greyed. The database checks everything again.
 */
export function ExpressTransferPanel({
  team,
  free,
  rules,
  open,
  used,
  sign,
  onClose,
}: ExpressTransferPanelProps) {
  const [outId, setOutId] = useState<string | null>(null);
  const [inId, setInId] = useState<string | null>(null);
  const [family, setFamily] = useState<DisciplineFamily | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [signed, setSigned] = useState<{ inName: string; outName: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const out = team.find((a) => a.athleteId === outId) ?? null;
  const incoming = free.find((a) => a.athleteId === inId) ?? null;
  const leagueFamilies = rules.quotas.map((q) => q.family);
  const groupOf = (f: DisciplineFamily) => managerFamilyOf(f, leagueFamilies);
  const sameGroup = out
    ? free
        .filter((a) => groupOf(a.family) === groupOf(out.family))
        .sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, "fr"))
    : [];
  const families = [...new Set(sameGroup.map((a) => a.family))];
  const candidates = family ? sameGroup.filter((a) => a.family === family) : sameGroup;
  const check = (a: TransferCandidate) => expressTransferCheck(rules, team, out!.athleteId, a);
  const preview = out && incoming ? check(incoming) : null;
  const ready = preview !== null && preview.problem === null;
  const why = (problem: TransferProblem | null) =>
    problem === null ? null : problem === "over_budget" ? text.tooExpensive : text.breaksTeam;

  const pickOut = (id: string) => {
    setOutId(id);
    setInId(null);
    setFamily(null);
    setError(null);
  };

  if (signed) {
    return (
      <section aria-label={text.sheetTitle} className="flex flex-col gap-3 py-2">
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border-2 border-game-gold bg-game-card p-4"
        >
          <p className="font-game text-3xl font-black uppercase text-game-gold-text">
            {text.signed}
          </p>
          <p className="font-semibold break-words">
            {text.signedText(signed.inName, signed.outName)}
          </p>
          <p className="text-sm text-game-ink-soft">{text.signedNote}</p>
        </div>
        <button type="button" onClick={onClose} className={GAME_OUTLINE_BUTTON}>
          {text.backToTeam}
        </button>
      </section>
    );
  }

  if (used || !open) {
    return (
      <section aria-label={text.sheetTitle} className="py-2">
        <p
          role={used ? "status" : undefined}
          className="rounded-xl border-2 border-game-edge bg-game-card p-4 font-semibold break-words"
        >
          {used ? text.used(used.inName, used.outName) : text.closed}
        </p>
      </section>
    );
  }

  const step = out ? "in" : "out";
  const help = !out
    ? text.helpOut
    : !incoming || !preview
      ? text.helpIn(out.name)
      : ready
        ? text.helpReady(out.name, incoming.name, preview.budgetAfter, rules.budget)
        : (why(preview.problem) ?? "");

  return (
    <section aria-label={text.sheetTitle} className="flex flex-col">
      <p className="mb-2 text-sm text-game-ink-soft">{text.hint}</p>
      {/* The two choices stay on top while the list scrolls under them. */}
      <div className="sticky top-0 z-10 -mx-4 -mt-3 grid grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)] items-center gap-1.5 border-b border-game-edge bg-game-card px-4 py-3">
        <Slot
          label={text.slotOut}
          value={out?.name ?? null}
          active={!out}
          onClick={() => {
            setOutId(null);
            setInId(null);
            setFamily(null);
            setError(null);
          }}
        />
        <Swap aria-hidden className="size-7 text-game-ink-soft" />
        <Slot
          label={text.slotIn}
          value={incoming?.name ?? null}
          active={!!out}
          disabled={!out}
          onClick={() => setInId(null)}
        />
      </div>

      <div className="flex flex-col gap-2 pt-3 pb-4">
        {step === "out" ? (
          <>
            <h3 className="text-sm font-bold text-game-ink-soft">{text.teamTitle(team.length)}</h3>
            <ul className="flex flex-col gap-1.5">
              {team.map((a) => (
                <AthleteRow
                  key={a.athleteId}
                  athlete={a}
                  on={a.athleteId === outId}
                  disabled={pending}
                  onPick={() => pickOut(a.athleteId)}
                />
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-bold text-game-ink-soft">
                {text.freeTitle(sameGroup.length)}
              </h3>
              <span className="text-sm text-game-ink-soft">
                {text.budget}{" "}
                <span className="font-game text-lg font-black tabular-nums text-game-gold-text">
                  {rules.budget}
                </span>
              </span>
            </div>
            {families.length > 1 && (
              <div
                role="group"
                aria-label={text.filterLabel}
                className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1"
              >
                {[null, ...families].map((f) => (
                  <button
                    key={f ?? "all"}
                    type="button"
                    aria-pressed={family === f}
                    onClick={() => setFamily(f)}
                    className={cn(
                      "min-h-11 shrink-0 rounded-full border-2 px-3.5 text-sm font-bold whitespace-nowrap focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
                      family === f
                        ? "border-game-gold bg-game-gold text-game-night"
                        : "border-game-edge-strong bg-game-card",
                    )}
                  >
                    {f ? text.families[f] : text.allFamilies}
                  </button>
                ))}
              </div>
            )}
            {candidates.length === 0 ? (
              <p className="text-sm text-game-ink-soft">{text.noneFree}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {candidates.map((a) => {
                  const problem = check(a).problem;
                  return (
                    <AthleteRow
                      key={a.athleteId}
                      athlete={a}
                      on={a.athleteId === inId}
                      disabled={pending || problem !== null}
                      note={why(problem)}
                      onPick={() => {
                        setInId(a.athleteId);
                        setError(null);
                      }}
                    />
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>

      {/* The bar stays at the bottom: one line of help, then the red button. */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-6 flex flex-col gap-1.5 border-t border-game-edge bg-game-card px-4 pt-3 pb-6">
        {error ? (
          <p role="alert" className="text-sm font-semibold text-game-alert-text">
            {messages.errors[error]}
          </p>
        ) : (
          <p className="min-h-5 text-sm text-game-ink-soft">{help}</p>
        )}
        <button
          type="button"
          disabled={pending || !ready}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              const result = await sendSafely(() => sign(out!.athleteId, incoming!.athleteId));
              if (result.error) setError(result.error);
              else setSigned({ inName: incoming!.name, outName: out!.name });
            });
          }}
          className={GAME_ACTION_BUTTON}
        >
          {pending ? text.signing : text.sign}
        </button>
      </div>
    </section>
  );
}

/**
 * « Transfert express » on the team page, folded (#1440): one outlined row, then the whole path
 * in a sheet over the page, which stays open on « Signé » until « Voir mon équipe ».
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
      {/* Once the sheet is closed, the page keeps the confirmation where the player is. */}
      {/* « signed » first: the page is revalidated after signing and then also passes `used`. */}
      {!open && (signed || props.used) && (
        <p role="status" className="font-bold break-words">
          {signed ? text.done(signed) : text.used(props.used!.inName, props.used!.outName)}
        </p>
      )}
      <BottomSheet game open={open} onClose={() => setOpen(false)} title={text.sheetTitle}>
        <ExpressTransferPanel
          {...props}
          onClose={() => setOpen(false)}
          sign={async (outId, inId) => {
            const result = await props.sign(outId, inId);
            if (!result.error) {
              setSigned(props.free.find((a) => a.athleteId === inId)?.name ?? "");
            }
            return result;
          }}
        />
      </BottomSheet>
    </>
  );
}
