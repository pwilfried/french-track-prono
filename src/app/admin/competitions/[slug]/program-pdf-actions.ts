"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  importProgramPdf,
  ProgramDuplicateError,
  readChoices,
  undoProgramImport,
} from "@/application/import-program-pdf";
import {
  previewProgramPdf,
  type ProgramPreview,
  type ProgramSource,
} from "@/application/preview-program-pdf";
import type { ProgramDuplicate } from "@/domain/program-plan";
import { MAX_FILE_BYTES, MAX_PASTE_CHARS } from "@/domain/race-history";
import {
  createPdfDocumentReader,
  createSupabaseAthleteAdminRepository,
  createSupabaseCompetitionAdminRepository,
  createSupabaseDisciplineRepository,
  createSupabaseProgramImportRepository,
} from "@/infra";

import { formText } from "../../../form-data";
import { publicDataChanged } from "../../../public-data";
import { adminOnly } from "../../guard";

type Client = Awaited<ReturnType<typeof adminOnly>>["client"];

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

const readPorts = (client: Client) => ({
  documents: createPdfDocumentReader(),
  disciplines: createSupabaseDisciplineRepository(client),
  athletes: createSupabaseAthleteAdminRepository(client),
  programs: createSupabaseProgramImportRepository(client),
});

/** The preview of a program from its start list PDF (#2057): read and matched, nothing created. */
export async function previewProgramPdfAction(
  data: FormData,
): Promise<{ preview: ProgramPreview } | { error: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    const preview = await previewProgramPdf(readPorts(client)).execute({
      competition: formText(data, "competition"),
      source: await sourceOf(data),
    });
    return { preview };
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    return { error: error.code };
  }
}

/**
 * Creates (or updates) the program: the file comes again and is read again, the preview rebuilt
 * and every answer checked on the server. Lands on the competition, which says what was written.
 */
export async function importProgramPdfAction(
  data: FormData,
): Promise<{ error: ErrorCode; duplicate?: ProgramDuplicate | null }> {
  const { client } = await adminOnly();
  const competition = formText(data, "competition");
  let target: string;
  try {
    let choices: unknown;
    try {
      choices = JSON.parse(String(data.get("choices") ?? "{}").slice(0, 200_000));
    } catch {
      throw new UseCaseError("PROGRAM_INVALID");
    }
    const done = await importProgramPdf({
      ...readPorts(client),
      competitions: createSupabaseCompetitionAdminRepository(client),
    }).execute({ competition, source: await sourceOf(data), choices: readChoices(choices) });
    publicDataChanged("event");
    target = `/admin/competitions/${competition}?programme=${[done.created, done.updated, done.entries, done.athletes].join("-")}`;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error instanceof ProgramDuplicateError) {
      return { error: error.code, duplicate: error.duplicate };
    }
    return { error: error.code };
  }
  revalidatePath("/admin/competitions");
  redirect(target);
}

/** « Tout annuler »: the last program import of the competition, while nobody predicted. */
export async function undoProgramImportAction(data: FormData) {
  const { client } = await adminOnly();
  const competition = formText(data, "competition");
  let target = `/admin/competitions/${competition}?enregistre=1`;
  try {
    await undoProgramImport({
      programs: createSupabaseProgramImportRepository(client),
    }).execute({ competition });
    publicDataChanged("event");
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = `/admin/competitions/${competition}?erreur=${error.code}`;
  }
  revalidatePath("/admin/competitions");
  redirect(target);
}
