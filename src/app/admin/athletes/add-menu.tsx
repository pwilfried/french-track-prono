import Link from "next/link";

import { messages } from "../../messages.fr";

const text = messages.adminAthletes.addMenu;

const item = "flex min-h-11 items-center rounded-xl px-3 font-semibold hover:bg-muted";

/** The red "+" of the athletes list (#2012): create, paste a start list, import a meeting. */
export function AddMenu() {
  return (
    <details className="relative self-end">
      <summary
        aria-label={text.label}
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-xl bg-primary text-primary-foreground [&::-webkit-details-marker]:hidden"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </summary>
      <div className="absolute right-0 top-12 z-10 flex w-60 flex-col rounded-card border border-border bg-card p-1.5 shadow-lg">
        <Link href="/admin/athletes?ajout=creer" className={item}>
          {text.create}
        </Link>
        <Link href="/admin/athletes?ajout=coller" className={item}>
          {text.paste}
        </Link>
        <Link href="/admin/meetings" className={item}>
          {text.importMeeting}
        </Link>
      </div>
    </details>
  );
}
