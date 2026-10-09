// The "resolved" helpers turn a preset-or-custom Terms field into the string
// that actually gets printed. Freight, Payment and Signatory all share the
// same shape (a choice, which may be the literal CUSTOM_TOKEN, plus a free-text
// field read only in that case) — covered together since a bug in one is
// almost always the same bug in the others.
import { describe, it, expect } from "vitest";
import {
  CUSTOM_TOKEN,
  makeInitialState,
  quoteReducer,
  resolvedFreight,
  resolvedPayment,
  resolvedSignatory,
  type Terms,
} from "./quoteReducer";

function terms(patch: Partial<Terms> = {}): Terms {
  return {
    freightChoice: "INCLUDED",
    freightCustom: "",
    paymentChoice: "50% ADVANCE",
    paymentCustom: "",
    insurance: "",
    delivery: "",
    inspection: "",
    unload: "",
    gst: "",
    validity: "",
    ...patch,
  };
}

describe("resolvedFreight", () => {
  it("prints the preset choice as-is", () => {
    expect(resolvedFreight(terms({ freightChoice: "EXTRA TO YOUR ACCOUNT" }))).toBe(
      "EXTRA TO YOUR ACCOUNT"
    );
  });

  it("prints the custom text, trimmed, when the choice is custom", () => {
    expect(
      resolvedFreight(terms({ freightChoice: CUSTOM_TOKEN, freightCustom: "  50% extra  " }))
    ).toBe("50% extra");
  });

  it("prints nothing for a blank custom freight — same as payment/signatory", () => {
    expect(resolvedFreight(terms({ freightChoice: CUSTOM_TOKEN, freightCustom: "   " }))).toBe("");
  });
});

describe("resolvedPayment", () => {
  it("prints the preset choice as-is", () => {
    expect(resolvedPayment(terms({ paymentChoice: "100% ADVANCE" }))).toBe("100% ADVANCE");
  });

  it("prints the custom text, trimmed, when the choice is custom", () => {
    expect(
      resolvedPayment(terms({ paymentChoice: CUSTOM_TOKEN, paymentCustom: "  net 30  " }))
    ).toBe("net 30");
  });
});

describe("resolvedSignatory", () => {
  it("prints the preset choice as-is", () => {
    expect(resolvedSignatory({ choice: "RIYA", custom: "" })).toBe("RIYA");
  });

  it("prints the custom text, trimmed, when the choice is custom", () => {
    expect(resolvedSignatory({ choice: CUSTOM_TOKEN, custom: "  Someone  " })).toBe("Someone");
  });
});

describe("a title typed into the Kind Attn name", () => {
  it("moves to the title box as it is typed", () => {
    let s = makeInitialState();
    s = quoteReducer(s, { type: "SET_CUSTOMER", field: "kindAttnTitle", value: "Mr" });
    s = quoteReducer(s, { type: "SET_CUSTOMER", field: "kindAttnName", value: "mr v" });
    expect(s.customer.kindAttnTitle).toBe("Mr");
    expect(s.customer.kindAttnName).toBe("V");
  });
  it("applies to an enquiry or a picked customer too", () => {
    const s = quoteReducer(makeInitialState(), {
      type: "SET_CUSTOMER_BULK",
      patch: { kindAttnTitle: "", kindAttnName: "Mrs Rao" },
    });
    expect(s.customer.kindAttnTitle).toBe("Mrs");
    expect(s.customer.kindAttnName).toBe("RAO");
  });
});
