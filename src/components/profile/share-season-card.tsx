import { messages } from "@/app/messages.fr";
import { ShareImageButton } from "@/components/share/share-image-button";
import { shareImageText } from "@/components/share/share-image-text";

/** « Partager ma carte de saison » (#388). */
export function ShareSeasonCard() {
  return (
    <ShareImageButton
      href="/profil/carte"
      text={shareImageText(messages.seasonCard)}
      label={messages.profile.card.share}
      name="share-season-card"
    />
  );
}
