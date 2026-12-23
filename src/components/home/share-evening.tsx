import { messages } from "@/app/messages.fr";
import { ShareImageButton } from "@/components/share/share-image-button";
import { shareImageText } from "@/components/share/share-image-text";

const text = messages.eveningCard;

/** The share icon, drawn with a stroke (no emoji, #1353). */
function ShareIcon() {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  );
}

/** « Partager ma soirée » (#1353): the evening story card, once the results of an evening are in. */
export function ShareEvening() {
  return (
    <ShareImageButton
      href="/profil/soiree"
      text={shareImageText(text)}
      label={
        <>
          <ShareIcon />
          {text.share}
        </>
      }
      name="share-evening-card"
    />
  );
}
