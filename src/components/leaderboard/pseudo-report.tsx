"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { useSuspended } from "@/components/sanctions/suspension";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { Bib as BibValue } from "@/domain/bib";
import { PSEUDO_REPORT_REASONS, type PseudoReportReason } from "@/domain/pseudo-report";
import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";

const text = messages.playerCard.report;

export type SendPseudoReport = (
  pseudo: string,
  reason: PseudoReportReason,
) => Promise<{ error?: ErrorCode }>;

const PseudoReports = createContext<{
  reported: (pseudo: string) => boolean;
  send: SendPseudoReport;
} | null>(null);

/**
 * Set around a ranking by `withPseudoReports` (src/app/pseudo-reports.tsx) for a signed-in player:
 * the pseudos they already reported, and how to report one. Without it, the cards offer nothing.
 */
export function PseudoReportProvider({
  reported,
  send,
  children,
}: {
  reported: readonly string[];
  send: SendPseudoReport;
  children: ReactNode;
}) {
  // The same player may stand in several rows, whose cards close and open again.
  const [sent, setSent] = useState<readonly string[]>([]);
  return (
    <PseudoReports
      value={{
        reported: (pseudo) => reported.includes(pseudo) || sent.includes(pseudo),
        async send(pseudo, reason) {
          const result = await send(pseudo, reason);
          if (!result.error) setSent((all) => [...all, pseudo]);
          return result;
        },
      }}
    >
      {children}
    </PseudoReports>
  );
}

/** « Signaler ce pseudo » at the foot of a player's card (#2388, boards/2380 screens 6 to 8). */
export function ReportPseudo({ pseudo, bib }: { pseudo: string; bib: BibValue }) {
  const reports = useContext(PseudoReports);
  const suspended = useSuspended();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  if (!reports) return null;
  return (
    <div className="mt-3 border-t border-border">
      {reports.reported(pseudo) ? (
        <p className="pt-3 text-center text-sm text-muted-foreground">{text.already}</p>
      ) : (
        <button
          type="button"
          disabled={suspended}
          onClick={() => setOpen(true)}
          className="-mb-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-bold text-accent-text focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none disabled:opacity-60"
        >
          <Flag />
          {text.open}
        </button>
      )}
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={sent ? text.sentTitle : text.open}
        game
      >
        <div className="flex flex-col gap-4 text-[15px]">
          <div className="flex items-center gap-3">
            <Bib number={String(bib.number)} band={bib.color} size="lg" />
            <p className="min-w-0 flex-1 text-lg font-bold [overflow-wrap:anywhere]">{pseudo}</p>
          </div>
          {sent ? (
            <p role="status" className="rounded-xl bg-game-tile p-3.5">
              <strong className="block">{text.sent}</strong>
              {text.sentText}
            </p>
          ) : (
            <ReportForm
              send={(reason) => reports.send(pseudo, reason)}
              onSent={() => setSent(true)}
            />
          )}
        </div>
      </BottomSheet>
    </div>
  );
}

function ReportForm({
  send,
  onSent,
}: {
  send: (reason: PseudoReportReason) => ReturnType<SendPseudoReport>;
  onSent: () => void;
}) {
  const [reason, setReason] = useState<PseudoReportReason | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason || pending) return;
        start(async () => {
          setError(null);
          let refused: ErrorCode | undefined;
          try {
            refused = (await send(reason)).error;
          } catch (failure) {
            reportError(failure, "pseudo-report");
            refused = "REPORT_UNAVAILABLE";
          }
          if (refused) setError(refused);
          else onSent();
        });
      }}
    >
      <fieldset disabled={pending} className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold">{text.question}</legend>
        {PSEUDO_REPORT_REASONS.map((r) => (
          <label
            key={r}
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-3.5 font-semibold has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-game-gold",
              r === reason ? "border-game-gold bg-game-highlight" : "border-game-edge",
            )}
          >
            <input
              type="radio"
              name="reason"
              value={r}
              checked={r === reason}
              onChange={() => setReason(r)}
              className="size-5 shrink-0 accent-game-gold-text"
            />
            {text.reasons[r]}
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-game-ink-soft">{text.anonymous}</p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[error]}
        </p>
      )}
      <button
        type="submit"
        disabled={!reason || pending}
        className={cn(GAME_ACTION_BUTTON, "mb-1")}
      >
        {pending ? text.sending : text.send}
      </button>
    </form>
  );
}

const Flag = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px]">
    <path
      d="M5 21V4M5 4h13l-3 4.5 3 4.5H5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
