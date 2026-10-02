// What the printed header does with an empty or messy customer name.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import QuotationPrint from "./QuotationPrint";
import { quoteDocument } from "../lib/quoteDocument";
import { makeInitialState, persistedQuote } from "../state/quoteReducer";

function html(name: string) {
  const state = makeInitialState();
  const q = persistedQuote({ ...state, customer: { ...state.customer, name } });
  return renderToStaticMarkup(<QuotationPrint {...quoteDocument(q)} />);
}

describe("M/S on the printed quote", () => {
  it("is left off when no company is typed", () => {
    expect(html("")).not.toContain("M/S");
    expect(html("   ")).not.toContain("M/S");
  });

  it("is left off when the name is only an M/s prefix", () => {
    expect(html("M/S ")).not.toContain("M/S");
  });

  it("is shown once, with the company, when there is one", () => {
    const out = html("ABC TRADERS");
    expect(out.match(/M\/S/g)).toHaveLength(1);
    expect(out).toContain("ABC TRADERS");
  });

  it("does not print M/S twice when the name already starts with it", () => {
    const out = html("M/S ABC TRADERS");
    expect(out.match(/M\/S/g)).toHaveLength(1);
  });
});
