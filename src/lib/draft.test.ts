// Draft autosave: the v1->v2 migration, and what counts as work worth keeping.
//
// Two real bugs are pinned here. A draft that didn't carry `savedQuoteId` turned
// the next save of an archived quote into a duplicate insert that failed on the
// unique-number constraint, losing the edits. And a `draftHasContent` that
// required a customer name or a line silently discarded terms-, notes- and
// discount-only work on refresh.
import { describe, it, expect, beforeEach } from "vitest";
import type { PersistedQuote } from "../state/quoteReducer";
import { makeInitialState } from "../state/quoteReducer";
import { loadSeed } from "../data/sheet";
import {
  saveDraft,
  loadDraft,
  clearDraft,
  draftHasContent,
  type DraftEnvelope,
} from "./draft";

// vitest runs in node here and jsdom isn't installed; a tiny stub exercises the
// real functions without adding a dependency or changing the vite config.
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

const KEY = "quoteDraftV1";
const { config } = loadSeed();

function blank(): PersistedQuote {
  const { config: _c, ...rest } = makeInitialState(config);
  return rest;
}

beforeEach(() => store.clear());

describe("draft round-trip", () => {
  it("preserves savedQuoteId and baseUpdatedAt", () => {
    const envelope: DraftEnvelope = {
      v: 2,
      quote: { ...blank(), notes: "hello" },
      savedQuoteId: "abc-123",
      baseUpdatedAt: "2026-07-30T11:00:00Z",
    };
    saveDraft(envelope);
    const back = loadDraft();
    expect(back?.savedQuoteId).toBe("abc-123");
    expect(back?.baseUpdatedAt).toBe("2026-07-30T11:00:00Z");
    expect(back?.quote.notes).toBe("hello");
  });

  it("returns null when there is no draft", () => {
    expect(loadDraft()).toBeNull();
  });

  it("clearDraft removes it", () => {
    saveDraft({ v: 2, quote: blank(), savedQuoteId: null, baseUpdatedAt: null });
    clearDraft();
    expect(loadDraft()).toBeNull();
  });
});

describe("migration from the old format", () => {
  it("restores a v1 draft (a bare quote, no version) rather than discarding it", () => {
    // Whoever is mid-quote when this ships has a v1 draft in their browser.
    const v1: PersistedQuote = { ...blank(), notes: "work in progress" };
    localStorage.setItem(KEY, JSON.stringify(v1));

    const back = loadDraft();
    expect(back?.v).toBe(2);
    expect(back?.quote.notes).toBe("work in progress");
    // A v1 draft can't know this, so it must not claim one.
    expect(back?.savedQuoteId).toBeNull();
    expect(back?.baseUpdatedAt).toBeNull();
  });

  it("discards a draft from a newer version rather than guessing at it", () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 99, quote: blank() }));
    expect(loadDraft()).toBeNull();
  });

  it("discards unparseable or wrong-shaped junk", () => {
    localStorage.setItem(KEY, "{not json");
    expect(loadDraft()).toBeNull();

    localStorage.setItem(KEY, JSON.stringify({ v: 2, quote: { nope: true } }));
    expect(loadDraft()).toBeNull();

    localStorage.setItem(KEY, JSON.stringify("a string"));
    expect(loadDraft()).toBeNull();
  });
});

describe("draftHasContent", () => {
  const wrap = (q: PersistedQuote, id: string | null = null): DraftEnvelope => ({
    v: 2,
    quote: q,
    savedQuoteId: id,
    baseUpdatedAt: null,
  });

  it("is false for no draft at all", () => {
    expect(draftHasContent(null, blank())).toBe(false);
  });

  it("is false for an untouched quote", () => {
    expect(draftHasContent(wrap(blank()), blank())).toBe(false);
  });

  it("ignores the date, so yesterday's untouched draft isn't 'content'", () => {
    // A blank quote seeds customer.date with today. Without this, an untouched
    // draft would look dirty forever and keep restoring a stale date over today's.
    const yesterday = { ...blank() };
    yesterday.customer = { ...yesterday.customer, date: "29.07.2026" };
    expect(draftHasContent(wrap(yesterday), blank())).toBe(false);
  });

  it("is true for a customer name", () => {
    const q = { ...blank() };
    q.customer = { ...q.customer, name: "ABC TRADERS" };
    expect(draftHasContent(wrap(q), blank())).toBe(true);
  });

  it("is true for notes only — the old heuristic threw this away", () => {
    expect(draftHasContent(wrap({ ...blank(), notes: "Rates valid 7 days" }), blank())).toBe(
      true
    );
  });

  it("is true for a discount only", () => {
    expect(
      draftHasContent(wrap({ ...blank(), additionalDiscountPct: 10 }), blank())
    ).toBe(true);
  });

  it("is true for an edited term only", () => {
    const q = { ...blank() };
    q.terms = { ...q.terms, validity: "TODAY ONLY" };
    expect(draftHasContent(wrap(q), blank())).toBe(true);
  });

  it("is true for a quote number only", () => {
    expect(draftHasContent(wrap({ ...blank(), quoteNumber: "PPF /9/2026-27" }), blank())).toBe(
      true
    );
  });

  it("is true for an otherwise-blank draft that is editing an archived quote", () => {
    // The id itself is the thing worth restoring: losing it is what turned the
    // next save into a duplicate insert.
    expect(draftHasContent(wrap(blank(), "abc-123"), blank())).toBe(true);
  });
});
