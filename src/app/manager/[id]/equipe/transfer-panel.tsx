"use client";

import {
  ExpressTransferPanel,
  type ExpressTransferPanelProps,
} from "@/components/manager/express-transfer";

import { signExpressTransferAction } from "../../joker-actions";

/** « Transfert express » on the team page (#1249), wired to the database. */
export function TransferPanel({
  leagueId,
  ...props
}: Omit<ExpressTransferPanelProps, "sign"> & { leagueId: string }) {
  return (
    <ExpressTransferPanel
      {...props}
      sign={(outId, inId) => signExpressTransferAction({ leagueId, outId, inId })}
    />
  );
}
