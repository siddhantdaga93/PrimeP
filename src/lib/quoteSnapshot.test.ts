import { describe, it, expect } from "vitest";
import { loadSeed } from "../data/sheet";
import {
  makeInitialState,
  persistedQuote as persisted,
  quoteReducer,
  type PersistedQuote,
} from "../state/quoteReducer";
import { quoteSnapshot } from "./quoteSnapshot";

const { config, prices } = loadSeed();

function quoteWithALine() {
  let state = makeInitialState(config);
  state = quoteReducer(state, {
    type: "SET_CUSTOMER_BULK",
    patch: { name: "ABC TRADERS" },
  });
  state = quoteReducer(state, { type: "ADD_LINE", row: prices[0], unit: prices[0].unit, qty: 5 });
  return state;
}

describe("quoteSnapshot", () => {
  it("is the same for the same quote rebuilt with its keys in another order", () => {
    const state = quoteWithALine();
    const q = persisted(state);
    const reordered = Object.fromEntries(Object.entries(q).reverse()) as PersistedQuote;
    expect(quoteSnapshot(reordered)).toBe(quoteSnapshot(q));
  });

  it("survives a round trip through RESTORE unchanged", () => {
    // Opening a quote from the archive goes through RESTORE; if that alone
    // changed the snapshot, every archived quote would open as "not generated".
    const state = quoteWithALine();
    const restored = quoteReducer(makeInitialState(config), {
      type: "RESTORE",
      payload: persisted(state),
    });
    expect(quoteSnapshot(persisted(restored))).toBe(quoteSnapshot(persisted(state)));
  });

  it("changes when a line's quantity changes", () => {
    const state = quoteWithALine();
    const edited = quoteReducer(state, {
      type: "UPDATE_LINE",
      id: state.lines[0].id,
      patch: { qty: 6 },
    });
    expect(quoteSnapshot(persisted(edited))).not.toBe(quoteSnapshot(persisted(state)));
  });

  it("changes when the customer changes", () => {
    const state = quoteWithALine();
    const edited = quoteReducer(state, { type: "SET_CUSTOMER", field: "name", value: "XYZ" });
    expect(quoteSnapshot(persisted(edited))).not.toBe(quoteSnapshot(persisted(state)));
  });
});
