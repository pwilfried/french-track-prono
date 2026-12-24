"use server";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  previewProgramPdf,
  type ProgramPreview,
  type ProgramSource,
} from "@/application/preview-program-pdf";
import { MAX_FILE_BYTES, MAX_PASTE_CHARS } from "@/domain/race-history";
import {
  createPdfDocumentReader,
  createSupabaseAthleteAdminRepository,
  createSupabaseDisciplineRepository,
} from "@/infra";

import { formText } from "../../../form-data";
import { adminOnly } from "../../guard";

/**
 * The file or the pasted text. A file is read in memory only, never written anywhere; one over
 * the limit is refused before it is read.
 */
async function sourceOf(data: FormData): Promise<ProgramSource> {
  if (formText(data, "source") === "text") {
    return { kind: "text", text: String(data.get("text") ?? "").slice(0, MAX_PASTE_CHARS) };
  }
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) throw new UseCaseError("PROGRAM_PDF_NO_TEXT");
  if (file.size > MAX_FILE_BYTES) throw new UseCaseError("PROGRAM_PDF_TOO_LONG");
  return { kind: "pdf", bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** The preview of a program from its start list PDF (#2057): read and matched, nothing created. */
export async function previewProgramPdfAction(
  data: FormData,
): Promise<{ preview: ProgramPreview } | { error: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    const preview = await previewProgramPdf({
      documents: createPdfDocumentReader(),
      disciplines: createSupabaseDisciplineRepository(client),
      athletes: createSupabaseAthleteAdminRepository(client),
    }).execute({ source: await sourceOf(data) });
    return { preview };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return { error: error.code };
  }
}
