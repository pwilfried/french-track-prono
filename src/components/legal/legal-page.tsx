import { BackHeader } from "@/components/game/back-header";
import { SECTION_TITLE } from "@/components/game/section-title";
import { messages } from "@/app/messages.fr";

type Section = { id?: string; heading: string; body: readonly string[] };

/** A legal text on the game page: back header, then sections of short paragraphs. */
export function LegalPage({
  title,
  subtitle,
  sections,
}: {
  title: string;
  subtitle: string;
  sections: readonly Section[];
}) {
  return (
    <main id="main" className="game-surface flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader href="/" label={messages.legal.back} title={title} subtitle={subtitle} />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-6">
        {sections.map((section) => (
          <section key={section.heading} id={section.id} className="flex flex-col gap-2">
            <h2 className={`${SECTION_TITLE} text-base`}>{section.heading}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph} className="max-w-prose leading-relaxed text-game-ink">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
