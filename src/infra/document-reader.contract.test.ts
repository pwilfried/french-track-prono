import { documentReaderContract, minimalPdf } from "./contract/document-reader.contract";
import { createInMemoryDocumentReader, createPdfDocumentReader, fakePdf } from "./index";

documentReaderContract("in-memory fake", () => ({
  reader: createInMemoryDocumentReader(),
  pdf: fakePdf,
}));

// The real reader needs no service: it runs everywhere.
documentReaderContract("unpdf", () => ({ reader: createPdfDocumentReader(), pdf: minimalPdf }));
