"use client";

import { useActionState } from "react";

import type { DisciplineSheetData } from "@/application/discipline-sheets";
import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { formatMark } from "@/domain/discipline";
import {
  RECORD_SCOPES,
  recordGenders,
  SHEET_LIMITS,
  type DisciplineRecord,
  type RecordScope,
} from "@/domain/discipline-sheet";
import type { EventGender } from "@/domain/event";

import { saveRecordAction, saveSheetTextsAction, type SheetState } from "./actions";

const t = messages.disciplines.sheet;
const FIELD =
  "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 py-2 text-base";

/** The sheet of a discipline (#1352), folded under its tolerance: its two texts and its records. */
export function SheetForm({ sheet }: { sheet: DisciplineSheetData }) {
  return (
    <details className="mt-2 rounded-xl border border-border">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-bold">
        {t.summary}
      </summary>
      <div className="flex flex-col gap-4 px-3 pb-3">
        <TextsForm sheet={sheet} />
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">{t.recordsTitle}</h3>
          <p className="text-xs text-muted-foreground">{t.recordsHint}</p>
          {recordGenders(sheet.name).flatMap((gender) =>
            RECORD_SCOPES.map((scope) => (
              <RecordForm
                key={`${gender}-${scope}`}
                sheet={sheet}
                gender={gender}
                scope={scope}
                record={sheet.records.find((r) => r.gender === gender && r.scope === scope)}
              />
            )),
          )}
        </section>
      </div>
    </details>
  );
}

function TextsForm({ sheet }: { sheet: DisciplineSheetData }) {
  const [state, action] = useActionState<SheetState, FormData>(saveSheetTextsAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="name" value={sheet.name} />
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t.description(sheet.name)}
        <textarea
          name="description"
          rows={4}
          maxLength={SHEET_LIMITS.description}
          defaultValue={sheet.description ?? ""}
          className={FIELD}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t.tip(sheet.name)}
        <textarea
          name="tip"
          rows={3}
          maxLength={SHEET_LIMITS.tip}
          defaultValue={sheet.tip ?? ""}
          className={FIELD}
        />
      </label>
      <p className="text-xs text-muted-foreground">{t.textsHint}</p>
      <div>
        <SubmitButton pendingLabel={messages.disciplines.saving} variant="muted">
          {t.saveTexts}
        </SubmitButton>
      </div>
      <Outcome state={state} />
    </form>
  );
}

function RecordForm({
  sheet,
  gender,
  scope,
  record,
}: {
  sheet: DisciplineSheetData;
  gender: EventGender;
  scope: RecordScope;
  record?: DisciplineRecord;
}) {
  const [state, action] = useActionState<SheetState, FormData>(saveRecordAction, {});
  const legend = `${t.record(scope, gender)} (${sheet.name})`;
  return (
    <form action={action} className="rounded-xl bg-muted/40 p-2">
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{t.record(scope, gender)}</legend>
        <input type="hidden" name="name" value={sheet.name} />
        <input type="hidden" name="gender" value={gender} />
        <input type="hidden" name="scope" value={scope} />
        <div className="grid grid-cols-[1fr_5rem] gap-2">
          <input
            name="mark"
            aria-label={`${t.mark}, ${legend}`}
            placeholder={t.mark}
            defaultValue={record ? formatMark(record.mark, sheet.unit) : ""}
            maxLength={12}
            inputMode="decimal"
            className={`${FIELD} font-mono`}
          />
          <input
            name="year"
            aria-label={`${t.year}, ${legend}`}
            placeholder={t.year}
            defaultValue={record ? String(record.year) : ""}
            maxLength={4}
            inputMode="numeric"
            className={`${FIELD} font-mono`}
          />
        </div>
        <input
          name="holder"
          aria-label={`${t.holder}, ${legend}`}
          placeholder={t.holderPlaceholder}
          defaultValue={record?.holder ?? ""}
          maxLength={SHEET_LIMITS.holder}
          className={FIELD}
        />
        {record && <p className="text-xs text-muted-foreground">{t.updatedOn(record.updatedOn)}</p>}
        <div>
          <SubmitButton pendingLabel={messages.disciplines.saving} variant="muted">
            {t.saveRecord}
          </SubmitButton>
        </div>
        <Outcome state={state} />
      </fieldset>
    </form>
  );
}

function Outcome({ state }: { state: SheetState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm font-semibold text-accent-text">
        {messages.errors[state.error]}
      </p>
    );
  if (state.saved)
    return (
      <p role="status" className="text-sm font-semibold text-success-text">
        {messages.disciplines.saved}
      </p>
    );
  return null;
}
