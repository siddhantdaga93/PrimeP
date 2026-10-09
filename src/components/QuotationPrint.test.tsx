// Past quotes are the record of what was sent. They must print exactly as they
// did when issued, whatever changes later for new quotes.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import QuotationPrint from "./QuotationPrint";
import OriginalPrint from "./QuotationPrint.layout1.fixture";
import { quoteDocument, isLegacyLayout } from "../lib/quoteDocument";
import { COMPANIES, PRINT_LAYOUT } from "../lib/companies";
import { toQuotePayload } from "../lib/quotePayload";
import { makeInitialState, persistedQuote, type Customer } from "../state/quoteReducer";

function quote(customer: Partial<Customer>, stamped: boolean | null) {
  const s = makeInitialState();
  const letterhead =
    stamped === null ? null : stamped ? { ...COMPANIES.PPF, layout: PRINT_LAYOUT } : { ...COMPANIES.PPF };
  return persistedQuote({ ...s, letterhead, customer: { ...s.customer, ...customer } });
}
const html = (q: ReturnType<typeof quote>) => renderToStaticMarkup(<QuotationPrint {...quoteDocument(q)} />);
const orig = (q: ReturnType<typeof quote>) => {
  const { legacyLayout, ...rest } = quoteDocument(q);
  void legacyLayout;
  return renderToStaticMarkup(<OriginalPrint {...rest} />);
};

const FULL = { name: "SKYWAY INTERNATIONAL", address: "SP ROAD", city: "BANGALORE", state: "KARNATAKA", pincode: "560002", mobile: "9880010979", kindAttnTitle: "Mr", kindAttnName: "G P SINGH" };

describe("an issued quote (stored letterhead, no layout stamp) prints exactly as it was sent", () => {
  for (const [label, c] of [
    ["full customer", FULL],
    ["no company name", { ...FULL, name: "" }],
    ["blank spaces as name", { ...FULL, name: "   " }],
    ["name with M/s prefix", { ...FULL, name: "M/S SKYWAY" }],
    ["no kind attn", { ...FULL, kindAttnName: "", kindAttnTitle: "" }],
    ["title already in the contact name", { ...FULL, kindAttnName: "MR VISHAL" }],
  ] as const) {
    it(`is identical to the original print: ${label}`, () => {
      const q = quote(c, false);
      expect(html(q)).toBe(orig(q));
    });
  }

  it("keeps the M/S label even with no company, as it was issued", () => {
    expect(html(quote({ ...FULL, name: "" }, false))).toContain("M/S");
  });

  it("keeps Kind Attn after the address block", () => {
    const out = html(quote(FULL, false));
    expect(out.indexOf("SP ROAD")).toBeLessThan(out.indexOf("KIND ATT"));
  });
});

describe("a new quote (layout 2)", () => {
  for (const stamped of [true, null] as const) {
    const q = (c: Partial<Customer>) => quote(c, stamped);
    it(`puts Kind Attn right under the company (${stamped === null ? "not issued yet" : "stamped"})`, () => {
      const out = html(q(FULL));
      expect(out.indexOf("SKYWAY INTERNATIONAL")).toBeLessThan(out.indexOf("KIND ATT"));
      expect(out.indexOf("KIND ATT")).toBeLessThan(out.indexOf("SP ROAD"));
    });
    it("leaves M/S off with no company, and Kind Attn is first", () => {
      const out = html(q({ ...FULL, name: "" }));
      expect(out).not.toContain("M/S");
      expect(out.indexOf("KIND ATT")).toBeLessThan(out.indexOf("SP ROAD"));
    });
    it("shows M/S once with a company", () => {
      expect(html(q({ ...FULL, name: "M/S ABC TRADERS" })).match(/M\/S/g)).toHaveLength(1);
    });
  }
});

describe("the contact title on the printed quote", () => {
  it("is MR. in capitals on a new quote", () => {
    expect(html(quote(FULL, true))).toContain("MR. G P SINGH");
    expect(html(quote(FULL, null))).toContain("MR. G P SINGH");
  });
  it("stays exactly as issued (Mr.) on a quote issued before", () => {
    const out = html(quote(FULL, false));
    expect(out).toContain("Mr. G P SINGH");
    expect(out).not.toContain("MR. G P SINGH");
  });
  it("covers Mrs and Ms as well on a new quote", () => {
    expect(html(quote({ ...FULL, kindAttnTitle: "Mrs" }, true))).toContain("MRS. G P SINGH");
    expect(html(quote({ ...FULL, kindAttnTitle: "Ms" }, true))).toContain("MS. G P SINGH");
  });
});

describe("the title is never printed twice", () => {
  const doubled = { ...FULL, kindAttnTitle: "Mr", kindAttnName: "MR VISHAL" };
  it("on a new quote: MR. VISHAL", () => {
    const out = html(quote(doubled, true));
    expect(out).toContain("MR. VISHAL");
    expect(out).not.toContain("MR. MR");
  });
  it("on a quote issued before: exactly as it was sent", () => {
    expect(html(quote(doubled, false))).toContain("Mr. MR VISHAL");
  });
});

describe("which layout a quote gets", () => {
  it("not issued yet (no stored letterhead) is new", () => expect(isLegacyLayout(null)).toBe(false));
  it("stored without a stamp is legacy", () => expect(isLegacyLayout({ ...COMPANIES.PPF })).toBe(true));
  it("stored with the current stamp is new", () =>
    expect(isLegacyLayout({ ...COMPANIES.PPF, layout: PRINT_LAYOUT })).toBe(false));

  it("saving a new quote stamps its letterhead", () => {
    const p = toQuotePayload(quote(FULL, null), "T") as { letterhead: { layout?: number } };
    expect(p.letterhead.layout).toBe(PRINT_LAYOUT);
  });

  it("saving an edit of an issued quote leaves its letterhead exactly as it was", () => {
    const stored = { ...COMPANIES.PPF };
    const s = makeInitialState();
    const q = persistedQuote({ ...s, letterhead: stored });
    const p = toQuotePayload(q, "T") as { letterhead: unknown };
    expect(p.letterhead).toEqual(stored);
    expect((p.letterhead as { layout?: number }).layout).toBeUndefined();
  });
});
