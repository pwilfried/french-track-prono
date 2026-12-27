"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { ScaleEditor } from "@/components/admin/scale-editor";
import type { ScaleValue } from "@/domain/scale";

import { draftQuery, draftValues } from "./draft";

/** The scale editor, its draft kept in the address: coming back from the review finds it again. */
export function ScaleDraftEditor({ current }: { current: ScaleValue[] }) {
  const path = usePathname();
  const params = useSearchParams();
  return (
    <ScaleEditor
      current={current}
      draft={draftValues(params)}
      onDraft={(changes) => {
        const query = draftQuery(changes);
        window.history.replaceState(null, "", query ? `${path}?${query}` : path);
      }}
      reviewHref={(changes) => `/admin/bareme/verifier?${draftQuery(changes)}`}
    />
  );
}
