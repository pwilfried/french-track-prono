import { UseCaseError } from "@/application/errors";

/**
 * A page block read on its own: when its use case fails, the page keeps the other blocks, shows
 * the fallback here, and the server log names the read and the error code (#763).
 */
export async function readOr<T, F>(label: string, read: Promise<T>, fallback: F): Promise<T | F> {
  try {
    return await read;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    logReadFailure(label, error);
    return fallback;
  }
}

/**
 * The server log line of a failed read: the read, the error code and, when the adapter gives one,
 * its technical cause (the table and the database code, #1815), never the query nor its ids.
 */
export function logReadFailure(label: string, error: UseCaseError): void {
  const cause = typeof error.cause === "string" ? ` (${error.cause})` : "";
  console.error(`read failed: ${label} ${error.code}${cause}`);
}
