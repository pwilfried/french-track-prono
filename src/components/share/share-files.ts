/** An image drawn by the server, as a file to share or to save. */
export async function fetchImageFile(href: string, fileName: string, name: string) {
  const response = await fetch(href);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return new File([await response.blob()], fileName, { type: "image/png" });
}

/** Saves a file on the device, under its name. */
export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * The native share sheet when the device can share these images (mobile), a download of each
 * otherwise (#388, #2618).
 */
export async function shareFiles(files: File[], title: string) {
  if (!navigator.canShare?.({ files })) {
    files.forEach(downloadFile);
    return;
  }
  try {
    await navigator.share({ files, title });
  } catch (error) {
    // Closing the share sheet is not an error.
    if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
  }
}
