"use client";

import { ShareButton } from "./share-button";
import { fetchImageFile } from "./share-files";
import type { ShareImageText } from "./share-image-text";

/**
 * Shares an image drawn by the server for the signed-in player (#388, #1353): the native share
 * sheet when the device can share an image (mobile), a download otherwise.
 */
export function ShareImageButton(props: {
  /** The route that draws the image, for the signed-in player only. */
  href: string;
  text: ShareImageText;
  /** The visible label; `text.share` when absent. */
  label?: React.ReactNode;
  /** Reported with an error, to tell the cards apart. */
  name: string;
}) {
  const { text } = props;

  async function image() {
    return [await fetchImageFile(props.href, text.fileName, props.name)];
  }

  return (
    <ShareButton
      files={image}
      title={text.shareTitle}
      label={props.label ?? text.share}
      accessibleName={text.share}
      busyLabel={text.preparing}
      errorText={text.error}
      name={props.name}
    />
  );
}
