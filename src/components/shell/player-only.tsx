"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** True on the back-office, which shows only the admin interface. */
export const isBackOffice = (pathname: string | null) =>
  pathname === "/admin" || (pathname ?? "").startsWith("/admin/");

/** True on the pages shown full screen: the welcome tour (#1340) and the install page (#2596). */
export const isFullScreen = (pathname: string | null) =>
  pathname === "/visite" || pathname === "/installer";

/** The player's navigation (header, bottom bar), left out of the back-office and full screens. */
export function PlayerOnly({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return isBackOffice(pathname) || isFullScreen(pathname) ? null : children;
}
