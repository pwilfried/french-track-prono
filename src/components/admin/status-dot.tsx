/** What the admin should see first on a line of a list: a dot and a word, in red when it is urgent. */
export function StatusDot({ label, urgent = false }: { label: string; urgent?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold ${urgent ? "text-accent-text" : "text-muted-foreground"}`}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {label}
    </span>
  );
}
