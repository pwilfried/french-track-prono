"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { messages } from "@/app/messages.fr";

import { NavIcon } from "./nav-icon";
import { isItemActive, MOBILE_NAV } from "./nav-items";

/** Bottom bar on phones (hidden from md): the five sections, the current one in red, with a red bar
 * over it in the light theme (#1546). */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label={messages.nav.label}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {MOBILE_NAV.map((item) => {
          const active = isItemActive(item, pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-[11px] tracking-tight ${
                  active
                    ? "font-bold text-accent-text dark:font-semibold"
                    : "font-semibold text-muted-foreground"
                }`}
              >
                {/* The red bar over the current tab, in the light theme (#1546). */}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-px h-[3px] w-7 rounded-b-[3px] bg-primary dark:hidden"
                  />
                )}
                <NavIcon icon={item.icon} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
