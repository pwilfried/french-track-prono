import { messages } from "@/app/messages.fr";

const text = messages.consent;
const LINK = "font-bold text-primary underline underline-offset-4";

/**
 * « J'ai lu et j'accepte les conditions d'utilisation et la politique de confidentialité. », both
 * links opening a new tab: the form being filled in stays as it is (#1341).
 */
export function TermsLabel() {
  return (
    <>
      {text.termsBefore}
      <a
        href="/conditions-utilisation"
        target="_blank"
        rel="noopener"
        aria-label={text.opensNewTab(text.termsLink)}
        className={LINK}
      >
        {text.termsLink}
      </a>
      {text.termsBetween}
      <a
        href="/confidentialite"
        target="_blank"
        rel="noopener"
        aria-label={text.opensNewTab(text.privacyLink)}
        className={LINK}
      >
        {text.privacyLink}
      </a>
      {text.termsAfter}
    </>
  );
}
