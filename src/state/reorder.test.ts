// MOVE_LINE and SORT_LINES — both scoped to stay within a line's own section,
// since a section is the printed grouping (by category/standard/joint) and
// moving a line out of it would need to decide which group it now belongs to.
import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import { makeInitialState, quoteReducer } from "./quoteReducer";

const { prices, config } = loadSeed();

const coupler63 = prices.find(
  (p) => p.category === "SPECTRA_PVC_FITTING" && p.productFamily === "Coupler" && p.sizeInch.includes("63mm")
)!;
const coupler20 = prices.find(
  (p) => p.category === "SPECTRA_PVC_FITTING" && p.productFamily === "Coupler" && p.sizeInch.includes("20mm")
)!;
const elbowHW = prices.find(
  (p) => p.category === "SPECTRA_PVC_FITTING" && p.productFamily === "Elbow HW" && p.sizeInch.includes("32mm")
)!;
// A different category entirely, so it lands in its own section.
const hdpe = prices.find((p) => p.category === "HDPE" && p.productFamily === "PE100")!;

function threeLines() {
  let state = makeInitialState(config);
  state = quoteReducer(state, { type: "ADD_LINE", row: coupler63, unit: "NOS", qty: 1 });
  state = quoteReducer(state, { type: "ADD_LINE", row: coupler20, unit: "NOS", qty: 1 });
  state = quoteReducer(state, { type: "ADD_LINE", row: elbowHW, unit: "NOS", qty: 1 });
  return state;
}

describe("MOVE_LINE", () => {
  it("swaps a line with its neighbour", () => {
    let state = threeLines();
    const [first, second, third] = state.lines;
    state = quoteReducer(state, { type: "MOVE_LINE", id: third.id, direction: "up" });
    expect(state.lines.map((l) => l.id)).toEqual([first.id, third.id, second.id]);
  });

  it("does nothing at the top of a section", () => {
    let state = threeLines();
    const before = state.lines.map((l) => l.id);
    state = quoteReducer(state, { type: "MOVE_LINE", id: before[0], direction: "up" });
    expect(state.lines.map((l) => l.id)).toEqual(before);
  });

  it("does nothing at the bottom of a section", () => {
    let state = threeLines();
    const before = state.lines.map((l) => l.id);
    state = quoteReducer(state, {
      type: "MOVE_LINE",
      id: before[before.length - 1],
      direction: "down",
    });
    expect(state.lines.map((l) => l.id)).toEqual(before);
  });

  it("never crosses into a different section", () => {
    let state = threeLines();
    state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: "MTR", qty: 1 });
    const hdpeLine = state.lines[3];
    const before = state.lines.map((l) => l.id);
    // The HDPE line is alone in its own section — "up" must not pull in the
    // PVC Fitting section's last line even though it's the adjacent array slot.
    state = quoteReducer(state, { type: "MOVE_LINE", id: hdpeLine.id, direction: "up" });
    expect(state.lines.map((l) => l.id)).toEqual(before);
  });
});

describe("SORT_LINES", () => {
  it("sorts by price without moving lines across sections", () => {
    let state = threeLines();
    state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: "MTR", qty: 1 });
    const hdpeId = state.lines[3].id;

    state = quoteReducer(state, { type: "SORT_LINES", key: "price" });

    // Still one line per original section slot — the HDPE line (alone in its
    // section) can't have moved regardless of its price relative to the others.
    expect(state.lines[3].id).toBe(hdpeId);
    // The three PVC Fitting lines are now ascending by price.
    const pvcPrices = state.lines.slice(0, 3).map((l) => l.listPrice);
    expect(pvcPrices).toEqual([...pvcPrices].sort((a, b) => a - b));
  });

  it("sorts by description alphabetically", () => {
    let state = threeLines();
    state = quoteReducer(state, { type: "SORT_LINES", key: "description" });
    const descriptions = state.lines.map((l) => l.description);
    expect(descriptions).toEqual([...descriptions].sort((a, b) => a.localeCompare(b)));
  });

  it("is a one-time action, not a persisted mode — a later move is unaffected", () => {
    let state = threeLines();
    state = quoteReducer(state, { type: "SORT_LINES", key: "price" });
    const afterSort = state.lines.map((l) => l.id);
    state = quoteReducer(state, { type: "MOVE_LINE", id: afterSort[1], direction: "up" });
    // The move took effect on top of the sorted order rather than being undone.
    expect(state.lines[0].id).toBe(afterSort[1]);
  });
});
