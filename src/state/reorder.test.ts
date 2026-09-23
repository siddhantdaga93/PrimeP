// Line reordering — free-form drag-and-drop (REORDER_LINE) and one-time bulk
// sorting (SORT_LINES). The printed quote is one flat, continuously-numbered
// list, so unlike the old section-scoped MOVE_LINE, a line can land anywhere.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { makeInitialState, quoteReducer } from "./quoteReducer";

const { prices, config } = loadSeed();

// Coupler exists in both the moulded and the fabricated range at overlapping
// sizes, so the spec has to be pinned or these pick whichever row comes first.
const coupler63 = prices.find(
  (p) =>
    p.category === "SPECTRA_PVC_FITTING" &&
    p.productFamily === "Coupler" &&
    p.spec === "Moulded" &&
    p.sizeInch.includes("63mm")
)!;
const coupler20 = prices.find(
  (p) =>
    p.category === "SPECTRA_PVC_FITTING" &&
    p.productFamily === "Coupler" &&
    p.spec === "Moulded" &&
    p.sizeInch.includes("20mm")
)!;
const elbowHW = prices.find(
  (p) =>
    p.category === "SPECTRA_PVC_FITTING" &&
    p.productFamily === "Elbow" &&
    p.spec === "HW (Heavy)" &&
    p.sizeInch.includes("32mm")
)!;
// A different category entirely — under the old model this got its own section.
const hdpe = prices.find((p) => p.category === "HDPE" && p.productFamily === "HDPE Pipe PE100")!;

function threeLines() {
  let state = makeInitialState(config);
  state = quoteReducer(state, { type: "ADD_LINE", row: coupler63, unit: "NOS", qty: 1 });
  state = quoteReducer(state, { type: "ADD_LINE", row: coupler20, unit: "NOS", qty: 1 });
  state = quoteReducer(state, { type: "ADD_LINE", row: elbowHW, unit: "NOS", qty: 1 });
  return state;
}

describe("REORDER_LINE", () => {
  it("moves a line to just before another", () => {
    let state = threeLines();
    const [first, second, third] = state.lines;
    state = quoteReducer(state, { type: "REORDER_LINE", id: third.id, beforeId: first.id });
    expect(state.lines.map((l) => l.id)).toEqual([third.id, first.id, second.id]);
  });

  it("moves a line to the end when beforeId is null", () => {
    let state = threeLines();
    const [first, second, third] = state.lines;
    state = quoteReducer(state, { type: "REORDER_LINE", id: first.id, beforeId: null });
    expect(state.lines.map((l) => l.id)).toEqual([second.id, third.id, first.id]);
  });

  it("crosses freely between different categories — no section boundary", () => {
    // Under the old MOVE_LINE, the HDPE line (alone in its own section) couldn't
    // be moved next to the PVC Fitting lines at all. Free-form drag has no such
    // limit — the printed quote is one flat list, not grouped sub-lists.
    let state = threeLines();
    state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: "MTR", qty: 1 });
    const hdpeLine = state.lines[3];
    const firstLine = state.lines[0];
    state = quoteReducer(state, {
      type: "REORDER_LINE",
      id: hdpeLine.id,
      beforeId: firstLine.id,
    });
    expect(state.lines[0].id).toBe(hdpeLine.id);
  });

  it("does nothing when dropped on itself", () => {
    let state = threeLines();
    const before = state.lines.map((l) => l.id);
    state = quoteReducer(state, {
      type: "REORDER_LINE",
      id: before[1],
      beforeId: before[1],
    });
    expect(state.lines.map((l) => l.id)).toEqual(before);
  });

  it("keeps every line — nothing is dropped in the splice", () => {
    let state = threeLines();
    const idsBefore = [...state.lines.map((l) => l.id)].sort();
    state = quoteReducer(state, {
      type: "REORDER_LINE",
      id: state.lines[2].id,
      beforeId: state.lines[0].id,
    });
    expect([...state.lines.map((l) => l.id)].sort()).toEqual(idsBefore);
  });
});

describe("SORT_LINES", () => {
  it("sorts by price across the whole quote, no section limit", () => {
    let state = threeLines();
    state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: "MTR", qty: 1 });
    state = quoteReducer(state, { type: "SORT_LINES", key: "price" });
    const prices = state.lines.map((l) => l.listPrice);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("sorts by description alphabetically", () => {
    let state = threeLines();
    state = quoteReducer(state, { type: "SORT_LINES", key: "description" });
    const descriptions = state.lines.map((l) => l.description);
    expect(descriptions).toEqual([...descriptions].sort((a, b) => a.localeCompare(b)));
  });

  it("sorts by category, keeping same-category lines in their original order", () => {
    // Interleave two categories so a naive sort could plausibly reorder within
    // a category — a stable sort must not.
    let state = makeInitialState(config);
    state = quoteReducer(state, { type: "ADD_LINE", row: coupler63, unit: "NOS", qty: 1 });
    state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: "MTR", qty: 1 });
    state = quoteReducer(state, { type: "ADD_LINE", row: coupler20, unit: "NOS", qty: 1 });
    const couplerIdsBefore = state.lines
      .filter((l) => l.category === coupler63.category)
      .map((l) => l.id);

    state = quoteReducer(state, { type: "SORT_LINES", key: "category" });

    const categories = state.lines.map((l) => l.category);
    expect(categories).toEqual([...categories].sort((a, b) => a.localeCompare(b)));
    const couplerIdsAfter = state.lines
      .filter((l) => l.category === coupler63.category)
      .map((l) => l.id);
    expect(couplerIdsAfter).toEqual(couplerIdsBefore);
  });

  it("is a one-time action, not a persisted mode — a later drag is unaffected", () => {
    let state = threeLines();
    state = quoteReducer(state, { type: "SORT_LINES", key: "price" });
    const afterSort = state.lines.map((l) => l.id);
    state = quoteReducer(state, {
      type: "REORDER_LINE",
      id: afterSort[2],
      beforeId: afterSort[0],
    });
    // The move took effect on top of the sorted order rather than being undone.
    expect(state.lines[0].id).toBe(afterSort[2]);
  });
});
