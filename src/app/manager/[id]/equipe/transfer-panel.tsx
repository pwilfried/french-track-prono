"use client";

import {
  ExpressTransferRow,
  type ExpressTransferPanelProps,
} from "@/components/manager/express-transfer";

import { signExpressTransferAction } from "../../joker-actions";
import { PlayFieldset } from "@/components/sanctions/suspension";

/** « Transfert express » on the team page (#1249), wired to the database. */
export function TransferPanel({
  leagueId,
  ...props
}: Omit<ExpressTransferPanelProps, "sign"> & { leagueId: string }) {
  return (
    <PlayFieldset>
      <ExpressTransferRow
        {...props}
        sign={(outId, inId) => signExpressTransferAction({ leagueId, outId, inId })}
      />
    </PlayFieldset>
  );
}
