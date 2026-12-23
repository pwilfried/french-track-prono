import { messages } from "@/app/messages.fr";
import { ShareImageButton } from "@/components/share/share-image-button";

/** « Partager ma carte de saison » (#388). */
export function ShareSeasonCard() {
  return (
    <ShareImageButton
      href="/profil/carte"
      text={messages.seasonCard}
      label={messages.profile.card.share}
      name="share-season-card"
    />
  );
}
