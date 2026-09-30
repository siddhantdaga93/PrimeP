// Quotation or proforma invoice — a choice made per document.
//
// Every printout used to carry both names ("QUOTATION / PROFORMA INVOICE.") so
// one template could serve either. Now a document says which it is: the editor
// header offers "Quotation Generator" / "Proforma Invoice Generator", and the
// choice is saved with the quote.
//
// Quotes issued before the choice existed have none (null). They keep printing
// exactly as they were issued, dot and all — a saved document is never re-worded behind
// the customer's back — until someone edits one, which files it as a quotation.
export type DocumentType = "quotation" | "proforma";

export const DEFAULT_DOCUMENT_TYPE: DocumentType = "quotation";

type Wording = {
  /** The editor header's name for the tool, e.g. "Quotation Generator". */
  generator: string;
  /** Short name for lists and tags. */
  short: string;
  /** The title line across the top of the printout. */
  printTitle: string;
  /** Label ahead of the number in the printout's details block. */
  numberLabel: string;
};

export const DOCUMENT_WORDING: Record<DocumentType, Wording> = {
  quotation: {
    generator: "Quotation Generator",
    short: "Quotation",
    printTitle: "QUOTATION",
    numberLabel: "Q N :",
  },
  proforma: {
    generator: "Proforma Invoice Generator",
    short: "Proforma invoice",
    printTitle: "PROFORMA INVOICE",
    numberLabel: "P I :",
  },
};

export const DOCUMENT_TYPES: DocumentType[] = ["quotation", "proforma"];

/** Anything stored or drafted that isn't a known type reads as "no choice made". */
export function parseDocumentType(x: unknown): DocumentType | null {
  return x === "quotation" || x === "proforma" ? x : null;
}

/** Quotes issued before the choice existed print their original combined wording. */
export const LEGACY_NUMBER_LABEL = "Q N -- P I :";
