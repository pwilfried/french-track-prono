import {
  CURRENT_VERSIONS,
  LEGAL_TEXTS,
  lastAcceptance,
  pendingTexts,
  type Acceptance,
  type LegalText,
  type LegalVersions,
} from "@/domain/consent";

import { UseCaseError } from "./errors";

/** Port: the texts a player accepted, add only (#1341). Real adapter = Supabase, fake = in memory. */
export interface ConsentRepository {
  /** Every version the player accepted, any order. */
  listMine(userId: string): Promise<Acceptance[]>;
  /** Records these versions as accepted now; a version already accepted keeps its first date. */
  accept(userId: string, texts: { text: LegalText; version: string }[]): Promise<void>;
}

type Ports = { consents: ConsentRepository; current?: LegalVersions };

/** The player ticks « J'ai lu et j'accepte… »: the versions in force of both texts are recorded. */
export function acceptLegalTexts(ports: Ports) {
  const current = ports.current ?? CURRENT_VERSIONS;
  return {
    async execute(input: { userId: string; accepted: boolean }): Promise<void> {
      if (!input.accepted) throw new UseCaseError("TERMS_NOT_ACCEPTED");
      await ports.consents.accept(
        input.userId,
        LEGAL_TEXTS.map((text) => ({ text, version: current[text] })),
      );
    },
  };
}

export type MyConsents = {
  pending: LegalText[];
  /** Each text, in the order of LEGAL_TEXTS, with its last acceptance (null: never accepted). */
  texts: { text: LegalText; last: Acceptance | null; upToDate: boolean }[];
};

/** « Mes consentements »: what the player accepted, and when. */
export function getMyConsents(ports: Ports) {
  const current = ports.current ?? CURRENT_VERSIONS;
  return {
    async execute(input: { userId: string }): Promise<MyConsents> {
      const accepted = await ports.consents.listMine(input.userId);
      const pending = pendingTexts(accepted, current);
      return {
        pending,
        texts: LEGAL_TEXTS.map((text) => ({
          text,
          last: lastAcceptance(accepted, text),
          upToDate: !pending.includes(text),
        })),
      };
    },
  };
}

/**
 * The texts the player must accept before playing, for the proxy: "unavailable" instead of an
 * error when they cannot be read, so the page still loads. Unknown errors are bugs and stay visible.
 */
export function lookUpPendingConsents(ports: Ports) {
  const current = ports.current ?? CURRENT_VERSIONS;
  return {
    async execute(input: { userId: string }): Promise<LegalText[] | "unavailable"> {
      try {
        return pendingTexts(await ports.consents.listMine(input.userId), current);
      } catch (error) {
        if (error instanceof UseCaseError) return "unavailable";
        throw error;
      }
    },
  };
}
