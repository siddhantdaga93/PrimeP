// Autosave the in-progress quote so a refresh / accidental close never loses work.
// Stored in localStorage (per device); config is never persisted (loaded fresh).
import type { PersistedQuote } from "../state/quoteReducer";

const KEY = "quoteDraftV1";

/**
 * The draft carries more than the quote itself.
 *
 * `savedQuoteId` matters most: without it, a rep who was editing an archived
 * quote when the tab crashed came back to a draft that had forgotten it was an
 * edit. The next Generate then INSERTed instead of UPDATEd, hit the
 * `quotes_number_unique` constraint, and the edits were lost with only a
 * "Not saved" chip to show for it.
 *
 * `baseUpdatedAt` is the archive's `updated_at` at the moment this quote was
 * loaded, used to detect that someone else changed it meanwhile.
 */
export type DraftEnvelope = {
  v: 2;
  quote: PersistedQuote;
  savedQuoteId: string | null;
  baseUpdatedAt: string | null;
};

/** Shape check loose enough to accept a v1 draft, strict enough to reject junk. */
function looksLikeQuote(x: unknown): x is PersistedQuote {
  const q = x as PersistedQuote | null;
  return Boolean(q && typeof q === "object" && q.customer && Array.isArray(q.lines));
}

export function saveDraft(envelope: DraftEnvelope): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(envelope));
  } catch {
    /* ignore quota / private-mode errors */
  }
}

export function loadDraft(): DraftEnvelope | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;

    const maybe = parsed as Partial<DraftEnvelope> & Partial<PersistedQuote>;

    // v1 drafts were a bare PersistedQuote with no version field. Migrate rather
    // than discard — someone mid-quote when this shipped shouldn't lose it.
    if (maybe.v === undefined) {
      return looksLikeQuote(parsed)
        ? { v: 2, quote: parsed, savedQuoteId: null, baseUpdatedAt: null }
        : null;
    }

    // A version from the future (a rolled-back deploy) is safer discarded than
    // guessed at.
    if (maybe.v !== 2 || !looksLikeQuote(maybe.quote)) return null;

    return {
      v: 2,
      quote: maybe.quote,
      savedQuoteId: maybe.savedQuoteId ?? null,
      baseUpdatedAt: maybe.baseUpdatedAt ?? null,
    };
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/**
 * True if a draft holds anything worth restoring.
 *
 * Compared structurally against a freshly-built blank quote rather than tested
 * for a customer name or a line — the old heuristic silently discarded a draft
 * holding only terms, notes, a discount or a quote number, which is real work.
 *
 * `customer.date` is excluded because a blank quote seeds it with today's date,
 * so an untouched draft from yesterday would otherwise always look dirty and
 * would keep restoring a stale date over today's.
 */
export function draftHasContent(
  draft: DraftEnvelope | null,
  blank: PersistedQuote
): boolean {
  if (!draft) return false;
  // Editing an archived quote is always worth restoring, whatever it contains.
  if (draft.savedQuoteId) return true;
  return stableJson(withoutDate(draft.quote)) !== stableJson(withoutDate(blank));
}

function withoutDate(q: PersistedQuote): PersistedQuote {
  return { ...q, customer: { ...q.customer, date: "" } };
}

/** JSON with object keys sorted, so key order alone can't fake a difference. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, val) => {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      return Object.fromEntries(
        Object.keys(val as Record<string, unknown>)
          .sort()
          .map((k) => [k, (val as Record<string, unknown>)[k]])
      );
    }
    return val;
  });
}
