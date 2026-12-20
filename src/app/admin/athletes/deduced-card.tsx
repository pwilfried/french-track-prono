import { messages } from "../../messages.fr";
import { takeDeducedDisciplinesAction } from "./actions";

const text = messages.adminAthletes.deduced;

/** "Prendre les n disciplines déduites" (#1318): one tap, then "Annuler" on the next screen. */
export function DeducedCard({ count }: { count: number }) {
  return (
    <section
      aria-label={text.take(count)}
      className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
    >
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <form action={takeDeducedDisciplinesAction}>
        <button
          type="submit"
          className="min-h-11 w-full rounded-full bg-primary px-4 font-bold text-primary-foreground"
        >
          {text.take(count)}
        </button>
      </form>
    </section>
  );
}
