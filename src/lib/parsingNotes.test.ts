// Same stub localStorage as rememberedLogin.test.ts — vitest runs in node here
// and jsdom isn't installed.
import { describe, it, expect, beforeEach } from "vitest";
import {
  loadParsingNotes,
  appendParsingNote,
  clearParsingNotes,
  formatParsingNotes,
} from "./parsingNotes";
import type { Resolution } from "./resolve";

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

beforeEach(() => store.clear());

const unavailable: Resolution = {
  status: "unavailable",
  line: { raw: "HDPE ELBOW 200MM", qty: 5, category: "HDPE_EF_FITTING", productFamily: "Elbow 90" },
  reason: `Elbow 90 isn't available in 200mm`,
  nearest: [],
};

describe("loadParsingNotes", () => {
  it("returns empty on a fresh browser", () => {
    expect(loadParsingNotes()).toEqual([]);
  });

  it("ignores a corrupted or hand-edited value rather than crashing", () => {
    store.set("primepipesParsingNotesV1", "{not json");
    expect(loadParsingNotes()).toEqual([]);
    store.set("primepipesParsingNotesV1", JSON.stringify([{ garbage: true }]));
    expect(loadParsingNotes()).toEqual([]);
  });
});

describe("appendParsingNote", () => {
  it("captures the resolver's own account alongside the rep's note", () => {
    appendParsingNote("HDPE ELBOW 200MM", unavailable, "actually we do stock this size");
    const [saved] = loadParsingNotes();
    expect(saved.raw).toBe("HDPE ELBOW 200MM");
    expect(saved.category).toBe("HDPE_EF_FITTING");
    expect(saved.productFamily).toBe("Elbow 90");
    expect(saved.resolverNote).toBe(`Elbow 90 isn't available in 200mm`);
    expect(saved.note).toBe("actually we do stock this size");
  });

  it("accumulates across calls rather than overwriting", () => {
    appendParsingNote("line one", null, "");
    appendParsingNote("line two", null, "");
    expect(loadParsingNotes()).toHaveLength(2);
  });

  it("records a flag with no note as a flag, not nothing", () => {
    // A blank note still says "this line was wrong" — that's data worth keeping.
    appendParsingNote("line one", unavailable, "");
    expect(loadParsingNotes()[0].note).toBe("");
  });

  it("handles a row the model set aside, which carries no resolution", () => {
    appendParsingNote("TOTAL (to be filled)", null, "this was actually a product");
    const [saved] = loadParsingNotes();
    expect(saved.category).toBeNull();
    expect(saved.resolverNote).toBe("read as not our supply");
  });

  it("caps history rather than growing forever", () => {
    for (let i = 0; i < 510; i++) appendParsingNote(`line ${i}`, null, "");
    const notes = loadParsingNotes();
    expect(notes).toHaveLength(500);
    // Oldest fall off first — the most recent 500 survive.
    expect(notes[0].raw).toBe("line 10");
    expect(notes[499].raw).toBe("line 509");
  });
});

describe("clearParsingNotes", () => {
  it("empties the saved history", () => {
    appendParsingNote("line one", null, "");
    clearParsingNotes();
    expect(loadParsingNotes()).toEqual([]);
  });
});

describe("formatParsingNotes", () => {
  it("returns empty text for no notes, not a hollow report", () => {
    expect(formatParsingNotes([])).toBe("");
  });

  it("reads as something pasteable straight into a doc or a chat", () => {
    appendParsingNote("HDPE ELBOW 200MM", unavailable, "we do stock this");
    const text = formatParsingNotes(loadParsingNotes());
    expect(text).toContain('"HDPE ELBOW 200MM"');
    expect(text).toContain("category: HDPE_EF_FITTING");
    expect(text).toContain("Resolver said:");
    expect(text).toContain("Rep's note: we do stock this");
  });

  it("says nothing was identified rather than an empty dash", () => {
    appendParsingNote("TOTAL", null, "");
    const text = formatParsingNotes(loadParsingNotes());
    expect(text).toContain("nothing identified");
  });

  it("omits a blank rep's-note line rather than printing an empty one", () => {
    appendParsingNote("line one", null, "");
    const text = formatParsingNotes(loadParsingNotes());
    expect(text).not.toContain("Rep's note:");
  });
});
