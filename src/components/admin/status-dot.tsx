const TONE = {
  neutral: "text-muted-foreground",
  urgent: "text-accent-text",
  /** The official league (#1327). */
  gold: "text-gold-ink",
};

/** What the admin should see first on a line of a list: a dot and a word, in red when it is urgent. */
export function StatusDot({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: keyof typeof TONE;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${TONE[tone]}`}>
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {label}
    </span>
  );
}
