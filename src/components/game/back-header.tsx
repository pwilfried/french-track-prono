import Link from "next/link";

import { ChevronLeft } from "./icons";
import { PAGE_TITLE } from "./section-title";

/**
 * The head of a page behind the profile (#1490): a chevron back (44 px, named by `label`) and the
 * title in Barlow Condensed capitals, with an optional line under it.
 */
export function BackHeader({
  href,
  label,
  title,
  subtitle,
}: {
  href: string;
  label: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <header className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <Link
          href={href}
          aria-label={label}
          className="inline-flex size-11 shrink-0 items-center justify-center"
        >
          <ChevronLeft className="size-6" />
        </Link>
        <h1 className={PAGE_TITLE}>{title}</h1>
      </div>
      {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
    </header>
  );
}
