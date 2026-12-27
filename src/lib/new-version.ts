const NEW_VERSION = "ftp:new-version";

/**
 * True when the server did not know the Server Action the page sent: the page comes from an earlier
 * release and nothing was done (#2652). Told by its name: `reportError` also runs on the server,
 * where the build refuses `unstable_isUnrecognizedActionError` of Next.js.
 */
export function isNewVersionError(error: unknown): boolean {
  return error instanceof Error && error.name === "UnrecognizedActionError";
}

/**
 * Opens « Une nouvelle version est en ligne » when `error` comes from a page of an earlier release.
 * For a catch block that shows its own message; `reportError` already does it.
 */
export function noticeNewVersion(error: unknown): void {
  if (isNewVersionError(error)) window.dispatchEvent(new Event(NEW_VERSION));
}

/** Calls `listener` at each such error, told by a catch block or caught by nothing. */
export function onNewVersion(listener: () => void): () => void {
  const onRejection = (event: PromiseRejectionEvent) => {
    if (isNewVersionError(event.reason)) listener();
  };
  window.addEventListener(NEW_VERSION, listener);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener(NEW_VERSION, listener);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
