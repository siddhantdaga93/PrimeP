import { describe, it, expect } from "vitest";
import { newQuoteNeedsConfirm, restorableMode } from "./quoteFlow";

describe("newQuoteNeedsConfirm", () => {
  it("never asks about an untouched quote", () => {
    expect(newQuoteNeedsConfirm({ untouched: true, isGenerated: false, saveState: "idle" })).toBe(false);
  });

  it("doesn't ask once the quote is generated and saved", () => {
    expect(newQuoteNeedsConfirm({ untouched: false, isGenerated: true, saveState: "saved" })).toBe(false);
  });

  it("doesn't ask about a quote opened from Past quotes and left as it was", () => {
    expect(newQuoteNeedsConfirm({ untouched: false, isGenerated: true, saveState: "idle" })).toBe(false);
  });

  it("asks about work that was never generated", () => {
    expect(newQuoteNeedsConfirm({ untouched: false, isGenerated: false, saveState: "idle" })).toBe(true);
  });

  it("asks about a generated quote changed since (it's no longer generated)", () => {
    expect(newQuoteNeedsConfirm({ untouched: false, isGenerated: false, saveState: "saved" })).toBe(true);
  });

  it("asks when the save failed, even though it looks generated", () => {
    expect(newQuoteNeedsConfirm({ untouched: false, isGenerated: true, saveState: "error" })).toBe(true);
    expect(newQuoteNeedsConfirm({ untouched: false, isGenerated: true, saveState: "conflict" })).toBe(true);
  });
});

describe("restorableMode", () => {
  it("brings a refresh back to the editor, review/done screen or Past quotes", () => {
    expect(restorableMode("edit")).toBe("edit");
    expect(restorableMode("preview")).toBe("preview");
    expect(restorableMode("quotes")).toBe("quotes");
    expect(restorableMode("customers")).toBe("customers");
  });

  it("sends the enquiry and trading screens (unsaved input) back to the editor", () => {
    expect(restorableMode("enquiry")).toBe("edit");
    expect(restorableMode("trading")).toBe("edit");
    expect(restorableMode(undefined)).toBe("edit");
  });
});
