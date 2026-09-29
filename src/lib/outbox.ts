// Quotes generated while Supabase couldn't be reached, waiting to upload.
//
// localStorage, not sessionStorage (unlike the draft): these quotes have been
// printed and may already be with the customer, so they must survive the tab,
// the browser and the computer being closed until Supabase has them. An item
// is only ever removed once the database has confirmed it (see uploadOutbox).
//
// Keyed by `clientRef`, the id the quote carries to the database as
// `client_ref`. Generating the same quote again replaces its entry rather than
// adding a second, and the database side uses the same id to make an upload
// that is retried — or raced by another tab — land exactly once.
import type { PersistedQuote } from "../state/quoteReducer";

const KEY = "primepipesOutboxV1";
const EVENT = "pp-outbox-change";

export type OutboxAttention =
  | { reason: "conflict"; by: string; at: string }
  | { reason: "number-taken" }
  | { reason: "failed"; message: string };

export type OutboxItem = {
  clientRef: string;
  /** "update" = an edit of a quote already in Past quotes. */
  kind: "new" | "update";
  quoteId: string | null;
  /** Past quotes' updated_at when the edit began, to catch someone else's save. */
  expectedUpdatedAt: string | null;
  quote: PersistedQuote;
  createdBy: string;
  /** When it was generated (ISO) — Past quotes files it at this time. */
  madeAt: string;
  deviceCode: string | null;
  /** Set when uploading needs a person to decide something. */
  attention: OutboxAttention | null;
  /**
   * Stamped on every put. An upload removes the entry only if it's still the
   * version it sent — a rep who generates the quote again mid-upload must not
   * have the newer version deleted along with the older one.
   */
  queuedAt?: string;
};

/** The computer's storage is full or blocked — the quote could NOT be kept. */
export class OutboxFullError extends Error {
  constructor() {
    super(
      "This computer couldn't store the quote (its browser storage is full or blocked), so it " +
        "hasn't been saved anywhere. Nothing has been printed. Free up space or use another " +
        "browser, then press Generate again."
    );
    this.name = "OutboxFullError";
  }
}

function looksLikeItem(x: unknown): x is OutboxItem {
  const i = x as OutboxItem | null;
  return Boolean(
    i &&
      typeof i === "object" &&
      typeof i.clientRef === "string" &&
      i.clientRef.length > 0 &&
      (i.kind === "new" || i.kind === "update") &&
      (i.kind === "new" || typeof i.quoteId === "string") &&
      i.quote &&
      typeof i.quote === "object" &&
      typeof i.quote.quoteNumber === "string" &&
      Array.isArray(i.quote.lines) &&
      typeof i.createdBy === "string" &&
      typeof i.madeAt === "string"
  );
}

function sortOldestFirst(items: OutboxItem[]): OutboxItem[] {
  return items.slice().sort((a, b) => a.madeAt.localeCompare(b.madeAt));
}

/** Everything waiting, oldest first. Unreadable entries are skipped, not fatal. */
export function readOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return sortOldestFirst(
      parsed.filter(looksLikeItem).map((i) => ({ ...i, attention: i.attention ?? null }))
    );
  } catch {
    return [];
  }
}

function notify(): void {
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* no window (tests) */
  }
}

function write(items: OutboxItem[]): void {
  try {
    if (items.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    throw new OutboxFullError();
  }
  notify();
}

/** Add a quote, or replace the entry with the same clientRef. Throws OutboxFullError. */
let lastStamp = "";

/** A stamp that differs on every put, even two in the same millisecond. */
function stamp(): string {
  let s = new Date().toISOString();
  if (s <= lastStamp) s = `${lastStamp}+`;
  lastStamp = s;
  return s;
}

export function putOutboxItem(item: OutboxItem): OutboxItem {
  const items = readOutbox();
  const stamped = { ...item, queuedAt: stamp() };
  const i = items.findIndex((x) => x.clientRef === item.clientRef);
  if (i === -1) items.push(stamped);
  else items[i] = stamped;
  write(sortOldestFirst(items));
  return stamped;
}

/**
 * Remove an entry. Given `queuedAt`, only if the stored entry is still that
 * version (see OutboxItem.queuedAt).
 */
export function removeOutboxItem(clientRef: string, queuedAt?: string): void {
  const items = readOutbox();
  const next = items.filter(
    (x) => x.clientRef !== clientRef || (queuedAt !== undefined && x.queuedAt !== queuedAt)
  );
  if (next.length !== items.length) write(next);
}

export function markOutboxAttention(clientRef: string, attention: OutboxAttention | null): void {
  const items = readOutbox();
  const i = items.findIndex((x) => x.clientRef === clientRef);
  if (i === -1) return;
  items[i] = { ...items[i], attention };
  try {
    write(items);
  } catch {
    /* can't record the note; the item is still there and will be retried */
  }
}

/** Call `cb` whenever the outbox changes — in this tab or another one. */
export function subscribeOutbox(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}
