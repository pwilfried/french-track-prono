"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** True on the back-office, which shows only the admin interface. */
export const isBackOffice = (pathname: string | null) =>
  pathname === "/admin" || (pathname ?? "").startsWith("/admin/");

/** True on the welcome tour (#1340), shown full screen. */
export const isWelcomeTour = (pathname: string | null) => pathname === "/visite";

/** The player's navigation (header, bottom bar), left out of the back-office and the tour. */
export function PlayerOnly({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return isBackOffice(pathname) || isWelcomeTour(pathname) ? null : children;
}
