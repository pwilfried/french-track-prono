import type { Sanction } from "@/domain/sanction";

/** Port: the signed-in player's own sanctions (#2380). Real adapter = Supabase, fake = in memory. */
export interface SanctionRepository {
  /** Theirs only, the latest ones. */
  listMine(): Promise<Sanction[]>;
  /** The message is closed; a suspension that runs stays to be told. */
  markRead(id: string): Promise<void>;
}

export function listMySanctions(ports: { sanctions: SanctionRepository }) {
  return { execute: () => ports.sanctions.listMine() };
}

export function closeSanctionNotice(ports: { sanctions: SanctionRepository }) {
  return { execute: (input: { id: string }) => ports.sanctions.markRead(input.id) };
}
