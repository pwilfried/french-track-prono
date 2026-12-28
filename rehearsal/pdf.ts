/** A text put on a page, in PDF points from the bottom left corner. */
export type Placed = { x: number; y: number; text: string; size?: number; bold?: boolean };

const latin1 = (text: string) =>
  [...text]
    .map((char) => {
      const code = char.codePointAt(0)!;
      if (code > 255) throw new Error(`« ${char} » is not a Latin-1 character`);
      if ("()\\".includes(char)) return `\\${char}`;
      return code < 127 ? char : `\\${code.toString(8)}`;
    })
    .join("");

/**
 * A PDF of plain text (A4, Helvetica), written by hand so that the rehearsals add no package: each
 * text sits where it is put, as the columns of a timing sheet do.
 */
export function writePdf(pages: Placed[][]): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ...pages.flatMap((texts, i) => {
      const content = texts
        .map(
          ({ x, y, text, size = 8, bold = false }) =>
            `BT /${bold ? "F2" : "F1"} ${size} Tf ${x} ${y} Td (${latin1(text)}) Tj ET`,
        )
        .join("\n");
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      ];
    }),
  ];
  let file = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = file.length;
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(file, "latin1"));
}
