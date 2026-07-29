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

describe("MOVE_SECTION", () => {
  // Sections are derived per category, so most hold a single line. Without
  // section-level moves that line is both first and last in its own section and
  // neither MOVE_LINE arrow does anything — reordering looks broken.
  function twoSections() {
    let state = makeInitialState(config);
    state = quoteReducer(state, { type: "ADD_LINE", row: coupler63, unit: "NOS", qty: 1 });
    state = quoteReducer(state, { type: "ADD_LINE", row: hdpe, unit: "MTR", qty: 1 });
    return state;
  }

  it("swaps two single-line sections that MOVE_LINE cannot touch", () => {
    let state = twoSections();
    expect(state.sections).toHaveLength(2);
    const [first, second] = state.sections;

    // Confirm the line arrows genuinely can't help here.
    const unchanged = quoteReducer(state, {
      type: "MOVE_LINE",
      id: state.lines[1].id,
      direction: "up",
    });
    expect(unchanged.lines.map((l) => l.id)).toEqual(state.lines.map((l) => l.id));

    state = quoteReducer(state, { type: "MOVE_SECTION", id: second.id, direction: "up" });
    expect(state.sections.map((s) => s.id)).toEqual([second.id, first.id]);
  });

  it("moves the section's lines with it, so print order follows", () => {
    let state = twoSections();
    const secondSectionId = state.sections[1].id;
    state = quoteReducer(state, {
      type: "MOVE_SECTION",
      id: secondSectionId,
      direction: "up",
    });
    expect(state.lines[0].sectionId).toBe(secondSectionId);
  });

  it("re-letters so A always comes first", () => {
    let state = twoSections();
    const secondSectionId = state.sections[1].id;
    state = quoteReducer(state, {
      type: "MOVE_SECTION",
      id: secondSectionId,
      direction: "up",
    });
    expect(state.sections[0].letter).toBe("A");
    expect(state.sections[1].letter).toBe("B");
    expect(state.sections[0].id).toBe(secondSectionId);
  });

  it("does nothing at the ends", () => {
    let state = twoSections();
    const before = state.sections.map((s) => s.id);
    state = quoteReducer(state, {
      type: "MOVE_SECTION",
      id: before[0],
      direction: "up",
    });
    expect(state.sections.map((s) => s.id)).toEqual(before);
    state = quoteReducer(state, {
      type: "MOVE_SECTION",
      id: before[1],
      direction: "down",
    });
    expect(state.sections.map((s) => s.id)).toEqual(before);
  });

  it("keeps every line — nothing is dropped in the rebuild", () => {
    let state = twoSections();
    state = quoteReducer(state, { type: "ADD_LINE", row: coupler20, unit: "NOS", qty: 1 });
    const idsBefore = [...state.lines.map((l) => l.id)].sort();
    state = quoteReducer(state, {
      type: "MOVE_SECTION",
      id: state.sections[1].id,
      direction: "up",
    });
    expect([...state.lines.map((l) => l.id)].sort()).toEqual(idsBefore);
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
