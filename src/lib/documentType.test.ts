import { describe, it, expect } from "vitest";
import { parseDocumentType, DOCUMENT_WORDING, DOCUMENT_TYPES } from "./documentType";

describe("documentType", () => {
  it("knows the two types and nothing else", () => {
    expect(parseDocumentType("quotation")).toBe("quotation");
    expect(parseDocumentType("proforma")).toBe("proforma");
    for (const junk of [null, undefined, "", "Quotation", "invoice", 1, {}]) {
      expect(parseDocumentType(junk)).toBeNull();
    }
  });

  it("gives each type one clear name, never both", () => {
    expect(DOCUMENT_WORDING.quotation.printTitle).toBe("QUOTATION.");
    expect(DOCUMENT_WORDING.proforma.printTitle).toBe("PROFORMA INVOICE.");
    for (const t of DOCUMENT_TYPES) {
      expect(DOCUMENT_WORDING[t].printTitle).not.toMatch(/\//);
      expect(DOCUMENT_WORDING[t].numberLabel).not.toMatch(/--/);
    }
  });

  it("names the generator for the header", () => {
    expect(DOCUMENT_WORDING.quotation.generator).toBe("Quotation Generator");
    expect(DOCUMENT_WORDING.proforma.generator).toBe("Proforma Invoice Generator");
  });
});
