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
import { COMPANIES } from "./companies";
import {
  saveDraft,
  loadDraft,
  clearDraft,
  draftHasContent,
  type DraftEnvelope,
} from "./draft";

// vitest runs in node here and jsdom isn't installed; a tiny stub exercises the
// real functions without adding a dependency or changing the vite config.
function makeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    api: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      get length() {
        return map.size;
      },
    } as Storage,
  };
}

// Both are needed now that drafts live in sessionStorage: localStorage is still
// touched, but only to evict the legacy draft left there by older builds.
const session = makeStorage();
const local = makeStorage();
(globalThis as unknown as { localStorage: Storage }).localStorage = local.api;
(globalThis as unknown as { window: { sessionStorage: Storage } }).window = {
  sessionStorage: session.api,
};

const KEY = "quoteDraftV1";
const { config } = loadSeed();

function blank(): PersistedQuote {
  const { config: _c, ...rest } = makeInitialState(config);
  return rest;
}

beforeEach(() => {
  session.map.clear();
  local.map.clear();
});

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

  it("keeps stored figures, totals and letterhead across a refresh", () => {
    // The draft is the only thing that survives a refresh, so it must carry
    // the figures exactly — a refreshed quote must not come back repriced.
    const quote = {
      ...blank(),
      totals: { ...blank().totals, subTotal: 25, grandTotal: 30, roundOff: 0.5 },
      letterhead: { ...COMPANIES.PPF, gstNo: "KEEP-ME" },
    };
    saveDraft({ v: 2, quote, savedQuoteId: null, baseUpdatedAt: null });
    const back = loadDraft()!.quote;
    expect(back.totals).toEqual(quote.totals);
    expect(back.letterhead?.gstNo).toBe("KEEP-ME");
  });

  it("remembers which step the rep was on, for a refresh", () => {
    const view = {
      mode: "preview" as const,
      generated: true,
      openedFromArchive: false,
      editIntent: { kind: "revise" as const },
    };
    saveDraft({ v: 2, quote: blank(), savedQuoteId: "id-1", baseUpdatedAt: null, view });
    expect(loadDraft()?.view).toEqual(view);
  });

  it("reads a draft without a view (older build) as the editor", () => {
    saveDraft({ v: 2, quote: blank(), savedQuoteId: null, baseUpdatedAt: null });
    expect(loadDraft()?.view).toBeUndefined();
  });

  it("never restores onto the enquiry or trading screens, and drops a junk intent", () => {
    session.map.set(
      KEY,
      JSON.stringify({
        v: 2,
        quote: blank(),
        savedQuoteId: null,
        baseUpdatedAt: null,
        view: { mode: "enquiry", generated: "yes", editIntent: { kind: "nonsense" } },
      })
    );
    expect(loadDraft()?.view).toEqual({
      mode: "edit",
      generated: false,
      openedFromArchive: false,
      editIntent: null,
    });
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

describe("drafts are scoped to the browser session", () => {
  // The bug: with the draft in localStorage it outlived the tab, so opening the
  // app restored a quote from a previous day as though it were today's work.
  it("saves to sessionStorage, not localStorage", () => {
    saveDraft({ v: 2, quote: { ...blank(), notes: "hi" }, savedQuoteId: null, baseUpdatedAt: null });
    expect(session.map.has(KEY)).toBe(true);
    expect(local.map.has(KEY)).toBe(false);
  });

  it("ignores a draft left in localStorage by an older build", () => {
    local.map.set(
      KEY,
      JSON.stringify({ v: 2, quote: { ...blank(), notes: "last week" }, savedQuoteId: null, baseUpdatedAt: null })
    );
    expect(loadDraft()).toBeNull();
  });

  it("evicts that legacy draft rather than leaving it to linger", () => {
    local.map.set(KEY, JSON.stringify({ v: 2, quote: blank(), savedQuoteId: null, baseUpdatedAt: null }));
    loadDraft();
    expect(local.map.has(KEY)).toBe(false);
  });
});

describe("rejecting drafts it can't trust", () => {
  it("does not resurrect an unversioned v1 draft", () => {
    // v1 drafts were bare, unversioned quotes and only ever lived in
    // localStorage — which is now read only to be cleared.
    const v1: PersistedQuote = { ...blank(), notes: "work in progress" };
    local.map.set(KEY, JSON.stringify(v1));
    expect(loadDraft()).toBeNull();
  });

  it("discards a draft from a newer version rather than guessing at it", () => {
    session.map.set(KEY, JSON.stringify({ v: 99, quote: blank() }));
    expect(loadDraft()).toBeNull();
  });

  it("discards unparseable or wrong-shaped junk", () => {
    session.map.set(KEY, "{not json");
    expect(loadDraft()).toBeNull();

    session.map.set(KEY, JSON.stringify({ v: 2, quote: { nope: true } }));
    expect(loadDraft()).toBeNull();

    session.map.set(KEY, JSON.stringify("a string"));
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
