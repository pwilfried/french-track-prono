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
