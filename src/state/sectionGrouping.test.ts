// Line descriptions when quoting from a customer enquiry.
//
// Grounded in a real issued quote (PPF 279 - SNC): every line there echoes the
// customer's own phrasing — "PVC COLLER 63MM ,6 Kg Pressure", misspelling included —
// so the customer can match our quote against their enquiry line by line.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { makeInitialState, quoteReducer, defaultDescription } from "./quoteReducer";

const { prices, config } = loadSeed();

const coupler = prices.find(
  (p) =>
    p.category === "SPECTRA_PVC_FITTING" &&
    p.productFamily === "Coupler" &&
    p.spec === "Moulded" &&
    p.sizeInch.includes("110mm")
)!;
const elbow = prices.find(
  (p) =>
    p.category === "SPECTRA_PVC_FITTING" &&
    p.productFamily === "Elbow" &&
    p.spec === "HW (Heavy)" &&
    p.sizeInch.includes("63mm")
)!;

describe("quoting from an enquiry", () => {
  it("keeps the customer's wording on each line", () => {
    let state = makeInitialState(config);
    state = quoteReducer(state, {
      type: "ADD_LINE",
      row: coupler,
      unit: "NOS",
      qty: 448,
      description: "110MM PVC COLLAR",
    });
    expect(state.lines[0].description).toBe("110MM PVC COLLAR");
    // The price still comes from the catalogue, not from the wording.
    expect(state.lines[0].listPrice).toBe(coupler.listPricePerUnit);
  });

  it("distinguishes two product families sharing one section", () => {
    // Sections group by category, so a coupler and an elbow land together and the
    // header can only name one of them. Without per-line wording the elbow would
    // print under a "COUPLER" heading as nothing but a size.
    let state = makeInitialState(config);
    state = quoteReducer(state, {
      type: "ADD_LINE",
      row: coupler,
      unit: "NOS",
      qty: 448,
      description: "110MM PVC COLLAR",
    });
    state = quoteReducer(state, {
      type: "ADD_LINE",
      row: elbow,
      unit: "NOS",
      qty: 20,
      description: "63MM PVC ELBOW",
    });

    expect(state.sections).toHaveLength(1);
    expect(state.lines.map((l) => l.description)).toEqual([
      "110MM PVC COLLAR",
      "63MM PVC ELBOW",
    ]);
  });

  it("falls back to the catalogue wording when no description is given", () => {
    // The manual Add-line path is unchanged: the printed format the reps already
    // reviewed still applies.
    let state = makeInitialState(config);
    state = quoteReducer(state, { type: "ADD_LINE", row: coupler, unit: "NOS", qty: 5 });
    expect(state.lines[0].description).toBe(defaultDescription(coupler));
  });

  it("prefills a manual line for something we don't stock", () => {
    let state = makeInitialState(config);
    state = quoteReducer(state, {
      type: "ADD_CUSTOM_LINE",
      patch: { description: "75MM PVC SHOE", qty: 160, unit: "NOS" },
    });
    const line = state.lines[0];
    expect(line.isCustom).toBe(true);
    expect(line.description).toBe("75MM PVC SHOE");
    expect(line.qty).toBe(160);
    expect(line.listPrice).toBe(0); // the rep types the price
  });
});
