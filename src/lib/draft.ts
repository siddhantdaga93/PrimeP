// Autosave the in-progress quote so a refresh never loses work.
// Config is never persisted (loaded fresh).
import type { PersistedQuote } from "../state/quoteReducer";
import { restorableMode, type EditIntent, type RestorableMode } from "./quoteFlow";

const KEY = "quoteDraftV1";

/**
 * sessionStorage, deliberately — the draft is crash/refresh insurance, not an
 * archive.
 *
 * In localStorage it outlived the browser session, so opening the app in the
 * morning restored last week's half-finished quote as if it were today's work:
 * a rep starting a fresh quote had to notice and Reset first, and one who
 * didn't notice would edit somebody else's leftovers. A finished quote's home
 * is Supabase (Generate saves it); anything still only in a draft is genuinely
 * in-progress work belonging to this sitting. Scoping it to the tab keeps the
 * refresh/crash protection and drops the stale-restore.
 */
function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null; // private mode / storage disabled
  }
}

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
  /**
   * The quote's own id for saving (client_ref) — kept so a refresh doesn't
   * turn the same quote into a second one in Past quotes or the outbox.
   * Optional: drafts from before it existed get a fresh one.
   */
  clientRef?: string;
  /**
   * Where the rep was, so a refresh lands them back on the same step rather
   * than always on the editor. Optional: drafts from before it existed simply
   * open on the editor, as they always did.
   */
  view?: DraftView;
};

export type DraftView = {
  mode: RestorableMode;
  /** The quote on screen was exactly as last generated (Done, not Review). */
  generated: boolean;
  /** Opened from Past quotes and not yet taken into Edit/Revise/Duplicate. */
  openedFromArchive: boolean;
  editIntent: EditIntent | null;
};

function readView(x: unknown): DraftView | undefined {
  const v = x as Partial<DraftView> | null;
  if (!v || typeof v !== "object") return undefined;
  const intent = v.editIntent as EditIntent | null | undefined;
  return {
    mode: restorableMode(v.mode),
    generated: v.generated === true,
    openedFromArchive: v.openedFromArchive === true,
    editIntent:
      intent && typeof intent === "object" && ["edit", "revise", "duplicate"].includes(intent.kind)
        ? intent
        : null,
  };
}

/** Shape check loose enough to accept a v1 draft, strict enough to reject junk. */
function looksLikeQuote(x: unknown): x is PersistedQuote {
  const q = x as PersistedQuote | null;
  return Boolean(q && typeof q === "object" && q.customer && Array.isArray(q.lines));
}

export function saveDraft(envelope: DraftEnvelope): void {
  try {
    store()?.setItem(KEY, JSON.stringify(envelope));
  } catch {
    /* ignore quota / private-mode errors */
  }
}

export function loadDraft(): DraftEnvelope | null {
  try {
    // Drop the old localStorage draft on the way past. It can never be read
    // again now that drafts are per-session, and it's the stale quote that
    // used to greet reps on opening the app.
    localStorage.removeItem(KEY);

    const raw = store()?.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;

    const maybe = parsed as Partial<DraftEnvelope> & Partial<PersistedQuote>;

    // There's deliberately no v1 migration here any more. v1 drafts were bare,
    // unversioned quotes and only ever lived in localStorage, which is now read
    // solely to be cleared — so nothing unversioned can reach this point.
    //
    // A version from the future (a rolled-back deploy) is safer discarded than
    // guessed at.
    if (maybe.v !== 2 || !looksLikeQuote(maybe.quote)) return null;

    return {
      v: 2,
      quote: maybe.quote,
      savedQuoteId: maybe.savedQuoteId ?? null,
      baseUpdatedAt: maybe.baseUpdatedAt ?? null,
      clientRef: typeof maybe.clientRef === "string" && maybe.clientRef ? maybe.clientRef : undefined,
      view: readView(maybe.view),
    };
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try {
    store()?.removeItem(KEY);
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
  // The document type is a setting that carries from one quote to the next
  // (like the company), not something typed — picking Proforma alone isn't work
  // worth a "start a new quote?" warning or a restore.
  return { ...q, docType: "quotation", customer: { ...q.customer, date: "" } };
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
