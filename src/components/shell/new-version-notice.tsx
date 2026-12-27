"use client";

import { useEffect, useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { onNewVersion } from "@/lib/new-version";

const text = messages.newVersion;

/**
 * Over a page left open during a release, once one of its actions was refused (#2652): nothing was
 * saved, and only a full page load brings the new version. An action no component catches shows the
 * same words in `global-error.tsx`.
 */
export function NewVersionNotice({
  reload = () => window.location.reload(),
}: {
  reload?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => onNewVersion(() => setOpen(true)), []);
  if (!open) return null;
  return (
    <BottomSheet game open onClose={() => setOpen(false)} title={text.title}>
      <div className="flex flex-col gap-4">
        <p>{text.body}</p>
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            reload();
          }}
          className={GAME_ACTION_BUTTON}
        >
          {loading ? text.reloading : text.reload}
        </button>
      </div>
    </BottomSheet>
  );
}
