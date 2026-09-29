import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  readOutbox,
  putOutboxItem,
  removeOutboxItem,
  markOutboxAttention,
  subscribeOutbox,
  OutboxFullError,
  type OutboxItem,
} from "./outbox";
import type { PersistedQuote } from "../state/quoteReducer";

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

// A minimal window: events only.
const target = new EventTarget();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("window", target);
});
afterEach(() => vi.unstubAllGlobals());

const quote = (n: string) => ({ quoteNumber: n, lines: [], customer: { name: "A" } }) as unknown as PersistedQuote;

const item = (ref: string, madeAt: string, n = `PPF /D1-${ref}/2026-27`): OutboxItem => ({
  clientRef: ref,
  kind: "new",
  quoteId: null,
  expectedUpdatedAt: null,
  quote: quote(n),
  createdBy: "MUKESH",
  madeAt,
  deviceCode: "D1",
  attention: null,
});

describe("outbox", () => {
  it("starts empty", () => {
    expect(readOutbox()).toEqual([]);
  });

  it("keeps quotes oldest first, whatever order they arrive in", () => {
    putOutboxItem(item("2", "2026-09-29T10:05:00Z"));
    putOutboxItem(item("1", "2026-09-29T10:00:00Z"));
    expect(readOutbox().map((i) => i.clientRef)).toEqual(["1", "2"]);
  });

  it("replaces a quote generated again instead of adding it twice", () => {
    putOutboxItem(item("1", "2026-09-29T10:00:00Z"));
    putOutboxItem({ ...item("1", "2026-09-29T10:00:00Z"), createdBy: "VIKAS" });
    expect(readOutbox()).toHaveLength(1);
    expect(readOutbox()[0].createdBy).toBe("VIKAS");
  });

  it("removes only the confirmed one", () => {
    putOutboxItem(item("1", "2026-09-29T10:00:00Z"));
    putOutboxItem(item("2", "2026-09-29T10:01:00Z"));
    removeOutboxItem("1");
    expect(readOutbox().map((i) => i.clientRef)).toEqual(["2"]);
    removeOutboxItem("nope");
    expect(readOutbox()).toHaveLength(1);
  });

  it("doesn't remove a newer version put while the older one was uploading", () => {
    putOutboxItem(item("1", "2026-09-29T10:00:00Z"));
    const sent = readOutbox()[0];
    putOutboxItem({ ...item("1", "2026-09-29T10:00:00Z"), createdBy: "EDITED" });
    removeOutboxItem("1", sent.queuedAt);
    expect(readOutbox().map((i) => i.createdBy)).toEqual(["EDITED"]);
    removeOutboxItem("1", readOutbox()[0].queuedAt);
    expect(readOutbox()).toEqual([]);
  });

  it("records and clears a note needing attention", () => {
    putOutboxItem(item("1", "2026-09-29T10:00:00Z"));
    markOutboxAttention("1", { reason: "conflict", by: "VIKAS", at: "x" });
    expect(readOutbox()[0].attention).toEqual({ reason: "conflict", by: "VIKAS", at: "x" });
    markOutboxAttention("1", null);
    expect(readOutbox()[0].attention).toBeNull();
  });

  it("skips unreadable entries rather than losing the rest", () => {
    store.set(
      "primepipesOutboxV1",
      JSON.stringify([{ junk: true }, item("1", "2026-09-29T10:00:00Z"), { ...item("u", "x"), kind: "update", quoteId: null }])
    );
    expect(readOutbox().map((i) => i.clientRef)).toEqual(["1"]);
    store.set("primepipesOutboxV1", "{broken");
    expect(readOutbox()).toEqual([]);
  });

  it("says so when the computer can't store the quote, and leaves the list as it was", () => {
    putOutboxItem(item("1", "2026-09-29T10:00:00Z"));
    const setItem = localStorage.setItem;
    localStorage.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    try {
      expect(() => putOutboxItem(item("2", "2026-09-29T10:01:00Z"))).toThrow(OutboxFullError);
    } finally {
      localStorage.setItem = setItem;
    }
    expect(readOutbox().map((i) => i.clientRef)).toEqual(["1"]);
  });

  it("tells listeners about changes here and in other tabs", () => {
    const cb = vi.fn();
    const off = subscribeOutbox(cb);
    putOutboxItem(item("1", "2026-09-29T10:00:00Z"));
    expect(cb).toHaveBeenCalledTimes(1);
    const other = new Event("storage") as StorageEvent;
    Object.defineProperty(other, "key", { value: "primepipesOutboxV1" });
    target.dispatchEvent(other);
    expect(cb).toHaveBeenCalledTimes(2);
    off();
    putOutboxItem(item("2", "2026-09-29T10:01:00Z"));
    expect(cb).toHaveBeenCalledTimes(2);
  });
});
