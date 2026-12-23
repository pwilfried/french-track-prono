/** What the button says, from the messages file. */
export type ShareImageText = {
  share: string;
  preparing: string;
  error: string;
  fileName: string;
  shareTitle: string;
};

/**
 * Only the strings the button needs: a message block also holds functions, which a server
 * component cannot pass to the client `ShareImageButton`. Kept out of its "use client" module so a
 * server component can call it.
 */
export function shareImageText(text: ShareImageText): ShareImageText {
  const { share, preparing, error, fileName, shareTitle } = text;
  return { share, preparing, error, fileName, shareTitle };
}
