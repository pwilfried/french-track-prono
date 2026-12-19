"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { ConfirmDialog } from "@/components/admin/admin-list";

import { messages } from "../../../messages.fr";
import { applyManagerPricesAction, type ApplyPricesState } from "../actions";

/**
 * « Appliquer les n prix suggérés » (#1265): asks first, says « … en cours » while the database
 * writes, then how many prices changed and when, where the admin is.
 */
export function ApplyPrices({ count, frozen }: { count: number; frozen: number }) {
  const t = messages.adminManagerPrices;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<ApplyPricesState | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      {count === 0 && !pending ? (
        <p className="rounded-card border border-border bg-card p-3.5 text-sm font-semibold">
          {t.upToDate}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setAsking(true)}
          disabled={pending}
          className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-primary px-4 text-lg font-bold text-primary-foreground disabled:opacity-60"
        >
          {pending ? t.applying : count === 1 ? t.applyOne : t.apply(count)}
        </button>
      )}
      {frozen > 0 && <p className="text-sm text-muted-foreground">{t.keptHint(frozen)}</p>}
      {state && "error" in state && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state && !("error" in state) && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {t.applied(state.updated, state.at)}
        </p>
      )}
      <ConfirmDialog
        pending={
          asking ? { title: t.confirmTitle(count), body: t.confirmBody, submit: t.confirm } : null
        }
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          startTransition(async () => {
            setState(await applyManagerPricesAction());
            router.refresh();
          });
        }}
      />
    </div>
  );
}
