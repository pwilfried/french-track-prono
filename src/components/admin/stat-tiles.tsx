/** The three figures at the top of a file of the back-office (mock-up boards/1323). */
export type Stat = {
  /** Null: there is no figure, `none` says so. */
  value: string | null;
  label: string;
  none?: string;
  gold?: boolean;
};

export function StatTiles({ stats }: { stats: Stat[] }) {
  return (
    <dl className="grid grid-cols-3 gap-2">
      {stats.map(({ value, label, none, gold }) => (
        <div key={label} className="flex flex-col justify-end rounded-xl bg-card px-3 py-2.5">
          <dd
            className={
              value === null
                ? "text-sm font-bold"
                : `font-game text-3xl leading-none font-bold tabular-nums ${gold ? "text-gold-ink" : ""}`
            }
          >
            {value ?? none}
          </dd>
          <dt className="text-sm text-muted-foreground">{label}</dt>
        </div>
      ))}
    </dl>
  );
}
