"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import type { TeamMember } from "@/application/admin-team";
import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { Bib } from "@/components/game/bib";
import { buttonVariants } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ChipStatus } from "@/components/ui/chip-status";
import { PSEUDO_MAX_LENGTH } from "@/domain/profile";
import { cn } from "@/lib/utils";

import { addAdminAction, removeAdminAction, type TeamState } from "./actions";

const text = messages.adminTeam;

export type TeamRow = TeamMember & { lastSignInLabel: string };

const field =
  "min-h-11 w-full min-w-0 rounded-xl border-2 border-border bg-background px-3 text-base focus-visible:border-primary focus-visible:outline-none";

/**
 * The admin team (#1297): each admin with their role, last sign-in and second factor (a row on
 * gold while it is not set up). The owner adds or removes an admin in a sheet over the page; with
 * no fresh code of the app, the buttons first lead to it.
 */
export function TeamAdmin({
  members,
  owner,
  fresh,
  freshHrefs,
  openAdd,
}: {
  members: TeamRow[];
  owner: boolean;
  fresh: boolean;
  freshHrefs: { add: string; remove: string };
  openAdd: boolean;
}) {
  const [adding, setAdding] = useState(openAdd);
  const [addKey, setAddKey] = useState(0);
  const [removing, setRemoving] = useState<TeamRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const startAdd = () => {
    setNotice(null);
    setAddKey((key) => key + 1);
    setAdding(true);
  };

  return (
    <div className="flex flex-col gap-3">
      {owner &&
        (fresh ? (
          <button type="button" onClick={startAdd} className={cn(buttonVariants(), "w-full")}>
            {text.add}
          </button>
        ) : (
          <div className="flex flex-col gap-1">
            <Link href={freshHrefs.add} className={cn(buttonVariants(), "w-full")}>
              {text.add}
            </Link>
            <p className="text-xs text-muted-foreground">{text.freshCodeFirst}</p>
          </div>
        ))}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-success-soft p-3 text-sm font-semibold text-success-ink"
        >
          {notice}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {members.map((member) => (
          <li
            key={member.id}
            className={cn(
              "flex flex-col gap-2 rounded-card border border-border p-3",
              member.secondFactor ? "bg-card" : "bg-gold-soft text-gold-ink",
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Bib number={String(member.bib.number)} band={member.bib.color} size="sm" />
              <span className="min-w-0 break-words font-extrabold">{member.pseudo}</span>
              <ChipStatus tone={member.role === "owner" ? "brand" : "neutral"}>
                {text.role[member.role]}
              </ChipStatus>
              <ChipStatus tone={member.secondFactor ? "ok" : "gold"} className="ml-auto">
                {member.secondFactor ? text.secondFactorOn : text.secondFactorPending}
              </ChipStatus>
            </div>
            <p className={cn("text-sm", member.secondFactor && "text-muted-foreground")}>
              {member.lastSignInLabel}
            </p>
            {!member.secondFactor && <p className="text-sm">{text.pendingHint}</p>}
            {owner &&
              member.role === "admin" &&
              (fresh ? (
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setRemoving(member);
                  }}
                  className={cn(buttonVariants({ variant: "outline" }), "self-start")}
                >
                  {text.remove(member.pseudo)}
                </button>
              ) : (
                <Link
                  href={freshHrefs.remove}
                  className={cn(buttonVariants({ variant: "outline" }), "self-start")}
                >
                  {text.remove(member.pseudo)}
                </Link>
              ))}
          </li>
        ))}
      </ul>
      {owner && fresh && (
        <BottomSheet open={adding} onClose={() => setAdding(false)} title={text.sheetTitle}>
          <AddForm
            key={addKey}
            onCancel={() => setAdding(false)}
            onDone={(pseudo) => {
              setAdding(false);
              setNotice(text.added(pseudo));
            }}
          />
        </BottomSheet>
      )}
      {owner && fresh && (
        <BottomSheet
          open={removing !== null}
          onClose={() => setRemoving(null)}
          title={removing ? text.removeTitle(removing.pseudo) : text.removeSubmit}
        >
          {removing && (
            <RemoveForm
              key={removing.id}
              member={removing}
              onCancel={() => setRemoving(null)}
              onDone={(pseudo) => {
                setRemoving(null);
                setNotice(text.removed(pseudo));
              }}
            />
          )}
        </BottomSheet>
      )}
    </div>
  );
}

/** Calls `onDone` once per successful answer of the server. */
function useDone(state: TeamState, onDone: (pseudo: string) => void) {
  const latest = useRef(onDone);
  useEffect(() => {
    latest.current = onDone;
  });
  useEffect(() => {
    if (state.done) latest.current(state.done);
  }, [state]);
}

function Actions({
  onCancel,
  submit,
  pending,
}: {
  onCancel: () => void;
  submit: string;
  pending: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={onCancel} className={buttonVariants({ variant: "muted" })}>
        {text.cancel}
      </button>
      <SubmitButton pendingLabel={pending}>{submit}</SubmitButton>
    </div>
  );
}

function ErrorLine({ state }: { state: TeamState }) {
  return state.error ? (
    <p role="alert" className="text-sm font-semibold text-accent-text">
      {messages.errors[state.error]}
    </p>
  ) : null;
}

function AddForm({ onCancel, onDone }: { onCancel: () => void; onDone: (pseudo: string) => void }) {
  const [state, action] = useActionState<TeamState, FormData>(addAdminAction, {});
  useDone(state, onDone);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-bold">{text.pseudoLabel}</span>
        <input
          name="pseudo"
          required
          maxLength={PSEUDO_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby="admin-pseudo-hint"
          className={field}
        />
        <span id="admin-pseudo-hint" className="text-xs text-muted-foreground">
          {text.pseudoHint}
        </span>
      </label>
      <p role="note" className="rounded-xl bg-gold-soft p-3 text-sm font-semibold text-gold-ink">
        ⚠️ {text.warning}
      </p>
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" name="confirm" value="1" required className="size-5 shrink-0" />
        {text.confirm}
      </label>
      <ErrorLine state={state} />
      <Actions onCancel={onCancel} submit={text.submit} pending={text.submitting} />
    </form>
  );
}

function RemoveForm({
  member,
  onCancel,
  onDone,
}: {
  member: TeamRow;
  onCancel: () => void;
  onDone: (pseudo: string) => void;
}) {
  const [state, action] = useActionState<TeamState, FormData>(removeAdminAction, {});
  useDone(state, onDone);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="userId" value={member.id} />
      <input type="hidden" name="pseudo" value={member.pseudo} />
      <p className="text-sm">{text.removeBody}</p>
      <ErrorLine state={state} />
      <Actions onCancel={onCancel} submit={text.removeSubmit} pending={text.removing} />
    </form>
  );
}
