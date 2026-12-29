"use client";

import { useState, type ComponentProps } from "react";

import { messages } from "@/app/messages.fr";
import { LineupBoard } from "@/components/manager/lineup-board";

import { saveLineupAction } from "../../../lineup-actions";
import { PlayFieldset } from "@/components/sanctions/suspension";
import { sendSafely } from "@/lib/safe-action";

/** The match sheet of one competition, wired to the database (#427, #1035). */
export function LineupForm({
  leagueId,
  competitionId,
  slug,
  ...board
}: Omit<ComponentProps<typeof LineupBoard>, "onValidate" | "error"> & {
  leagueId: string;
  competitionId: string;
  slug: string;
}) {
  const [error, setError] = useState<string>();
  return (
    <PlayFieldset>
      <LineupBoard
        {...board}
        error={error}
        onValidate={async (sheet) => {
          const result = await sendSafely(() =>
            saveLineupAction({ leagueId, competitionId, slug, sheet }),
          );
          setError(result.error ? messages.errors[result.error] : undefined);
          return !result.error;
        }}
      />
    </PlayFieldset>
  );
}
