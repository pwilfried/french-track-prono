import type { MembershipPeriods } from "@/domain/league";

/** A league member as the database functions give them (#1202): gone or not, with absences. */
export type MemberPeriodsJson = {
  left_at?: string | null;
  absences?: { left_at: string; back_at: string }[];
};

const iso = (value: string) => new Date(value).toISOString();

/** The departure and absences of a member, left out when they have none. */
export function periodsOf(m: MemberPeriodsJson): Omit<MembershipPeriods, "joinedAt"> {
  return {
    ...(m.left_at ? { leftAt: iso(m.left_at) } : {}),
    ...(m.absences && m.absences.length > 0
      ? { absences: m.absences.map((a) => ({ leftAt: iso(a.left_at), backAt: iso(a.back_at) })) }
      : {}),
  };
}
