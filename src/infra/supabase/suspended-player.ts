import { UseCaseError } from "@/application/errors";

/**
 * FT014: the database refuses what a suspended player writes, whatever the function or the table
 * (private.refuse_suspended_player, #2380). Throws ACCOUNT_SUSPENDED for it, nothing otherwise.
 */
export function throwIfSuspended(error: { code?: string } | null): void {
  if (error?.code === "FT014") throw new UseCaseError("ACCOUNT_SUSPENDED");
}
