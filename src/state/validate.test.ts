// What Generate requires before a quote can go out.
//
// Untested until now, and it gates the whole flow. The Signatory rule matters
// most: the editor has no signatory control, so if that check fails the rep's
// only way forward is the rep picker — which is why the validation banner makes
// it clickable.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { makeInitialState, quoteReducer, validateForGenerate } from "./quoteReducer";

const { config, prices } = loadSeed();
const hdpe = prices.find((p) => p.category === "HDPE")!;

/** A quote that passes, so each test can break exactly one thing. */
function validQuote() {
  let state = makeInitialState(config);
  state = quoteReducer(state, {
    type: "SET_CUSTOMER_BULK",
    patch: { name: "ABC TRADERS", address: "12 MG Road", pincode: "560034" },
  });
  state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: "MTR", qty: 5 });
  state = quoteReducer(state, {
    type: "SET_SIGNATORY",
    patch: { choice: "LALITHA", custom: "" },
  });
  return state;
}

describe("validateForGenerate", () => {
  it("passes a complete quote", () => {
    const v = validateForGenerate(validQuote());
    expect(v.ok).toBe(true);
    expect(v.missing).toEqual([]);
  });

  it("does not require a customer name", () => {
    // Nothing in the Customer block blocks Generate — a rep filling in a
    // quote before the customer's details are settled shouldn't be stopped.
    const state = quoteReducer(validQuote(), {
      type: "SET_CUSTOMER",
      field: "name",
      value: "   ",
    });
    expect(validateForGenerate(state).ok).toBe(true);
  });

  it("does not require an address", () => {
    // Optional like Pincode: the print leaves the line out when it's blank.
    const state = quoteReducer(validQuote(), {
      type: "SET_CUSTOMER",
      field: "address",
      value: "",
    });
    expect(validateForGenerate(state).missing).not.toContain("Address");
    expect(validateForGenerate(state).ok).toBe(true);
  });

  it("does not require a pincode", () => {
    // Plenty of enquiries arrive without one, and the print handles it — see
    // validateForGenerate.
    const state = quoteReducer(validQuote(), {
      type: "SET_CUSTOMER",
      field: "pincode",
      value: "",
    });
    expect(validateForGenerate(state).missing).not.toContain("Pincode");
    expect(validateForGenerate(state).ok).toBe(true);
  });

  it("lets optional contact fields be blank", () => {
    let state = validQuote();
    for (const field of ["mobile", "gst", "pincode"] as const) {
      state = quoteReducer(state, { type: "SET_CUSTOMER", field, value: "" });
    }
    expect(validateForGenerate(state).ok).toBe(true);
  });

  it("accepts well-formed pincode, mobile and GST", () => {
    let state = validQuote();
    state = quoteReducer(state, {
      type: "SET_CUSTOMER_BULK",
      patch: { pincode: "560034", mobile: "9876543210", gst: "29ABCDE1234F1Z5" },
    });
    expect(validateForGenerate(state).ok).toBe(true);
  });

  it.each([
    ["pincode", "56003", "Pincode"],
    ["mobile", "98765", "Mobile"],
    ["mobile", "98765 43210", "Mobile"], // spaces from before the field tidied itself
    ["gst", "29ABCDE1234F1Z", "Customer GST"],
    ["date", "31.02.2026", "Date"],
    ["date", "", "Date"],
  ] as const)("blocks a malformed %s (%s)", (field, value, label) => {
    const state = quoteReducer(validQuote(), { type: "SET_CUSTOMER", field, value });
    const v = validateForGenerate(state);
    expect(v.ok).toBe(false);
    expect(v.missing).toContain(label);
  });

  it("requires at least one line", () => {
    const base = validQuote();
    const state = quoteReducer(base, { type: "DELETE_LINE", id: base.lines[0].id });
    expect(validateForGenerate(state).missing).toContain("At least one line item");
  });

  it("requires a signatory", () => {
    const state = quoteReducer(validQuote(), {
      type: "SET_SIGNATORY",
      patch: { choice: "", custom: "" },
    });
    expect(validateForGenerate(state).missing).toContain("Signatory");
  });

  it("rejects a whitespace-only custom signatory", () => {
    // resolvedSignatory trims, so this would print as no signatory at all.
    const state = quoteReducer(validQuote(), {
      type: "SET_SIGNATORY",
      patch: { choice: "{custom}", custom: "   " },
    });
    expect(validateForGenerate(state).missing).toContain("Signatory");
  });

  it("accepts a real custom signatory", () => {
    const state = quoteReducer(validQuote(), {
      type: "SET_SIGNATORY",
      patch: { choice: "{custom}", custom: "R. SHARMA" },
    });
    expect(validateForGenerate(state).ok).toBe(true);
  });

  it("reports every missing field at once, not just the first", () => {
    // The banner lists them all, so a rep isn't sent round the loop repeatedly.
    const blank = makeInitialState(config);
    const v = validateForGenerate(blank);
    expect(v.ok).toBe(false);
    expect(v.missing).toEqual(
      expect.arrayContaining([
        "At least one line item",
        "Signatory",
      ])
    );
  });
});
