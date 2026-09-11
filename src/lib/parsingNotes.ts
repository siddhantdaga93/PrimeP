// Flagging a misparse for later prompt work — and remembering it past this tab.
//
// Some recognition misses (an elbow request returning pipe candidates, a
// product family the model didn't name) are prompt problems, not bugs to fix
// in this screen. The fix for those is iterating api/parse.ts's prompt against
// real examples, the way PROMPT_VERSION already tracks — but that only works
// with real examples in hand, and a rep mid-quote is not going to stop and
// write a bug report.
//
// So: a one-click flag on any row, with an optional note, saved to this
// browser immediately rather than only on a "copy" click — the review screen
// unmounts the moment the rep presses "Add to quote", and a note that only
// existed in component state would vanish with it. Accumulating in
// localStorage means nothing is lost even if nobody remembers to copy it out
// the same day; "Copy saved notes" in the toolbar reads the whole history
// whenever someone's ready to sit down and go through it.
//
// Same shape as rememberedLogin.ts: a versioned key, every localStorage call
// wrapped so private-mode or a full quota degrades to "nothing saved" rather
// than a crash mid-quote.
import type { Resolution } from "./resolve";

const KEY = "primepipesParsingNotesV1";
const MAX_ENTRIES = 500; // a rep's browser, not a database — cap it and move on

export type ParsingNote = {
  at: string; // ISO instant, for sorting and for context when reviewed later
  raw: string; // the customer's own wording, unchanged
  category: string | null;
  productFamily: string | null;
  size: string | null;
  /** What the resolver itself said, when it said anything — the model's own
   *  account of why this line was hard, worth keeping verbatim. */
  resolverNote: string | null;
  /** What the rep typed, explaining what's actually wrong. May be empty — a
   *  flag with no note still says "this line was wrong," which is data. */
  note: string;
};

function looksLikeNote(x: unknown): x is ParsingNote {
  const v = x as ParsingNote | null;
  return Boolean(
    v &&
      typeof v === "object" &&
      typeof v.at === "string" &&
      typeof v.raw === "string" &&
      typeof v.note === "string"
  );
}

export function loadParsingNotes(): ParsingNote[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(looksLikeNote);
  } catch {
    return [];
  }
}

/** What the resolver itself said about a line, condensed to one line of text. */
function resolverNoteFor(resolution: Resolution | null): string | null {
  if (!resolution) return "read as not our supply";
  if (resolution.status === "unavailable") return resolution.reason;
  if (resolution.status === "ambiguous" && resolution.notes.length > 0) {
    return resolution.notes.join("; ");
  }
  if (resolution.status === "matched" && resolution.notes.length > 0) {
    return resolution.notes.join("; ");
  }
  return null;
}

/** Add one flagged line. Oldest entries drop off past MAX_ENTRIES rather than
 *  growing localStorage without bound across months of use. */
export function appendParsingNote(
  raw: string,
  resolution: Resolution | null,
  note: string
): void {
  try {
    const existing = loadParsingNotes();
    const entry: ParsingNote = {
      at: new Date().toISOString(),
      raw,
      category: resolution?.line.category ?? null,
      productFamily: resolution?.line.productFamily ?? null,
      size: resolution?.line.size ?? null,
      resolverNote: resolverNoteFor(resolution),
      note,
    };
    const next = [...existing, entry].slice(-MAX_ENTRIES);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode / quota — the flag still shows on screen this session,
       it just won't be there next time */
  }
}

export function clearParsingNotes(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Render saved notes as plain text — something a rep can paste straight into
 * wherever this team tracks prompt fixes, no special tool required.
 */
export function formatParsingNotes(notes: ParsingNote[]): string {
  if (notes.length === 0) return "";
  return notes
    .map((n) => {
      const bits: string[] = [`[${n.at.slice(0, 10)}] "${n.raw}"`];
      const parsed = [
        n.category && `category: ${n.category}`,
        n.productFamily && `product: ${n.productFamily}`,
        n.size && `size: ${n.size}`,
      ].filter(Boolean);
      bits.push(`  Parsed as — ${parsed.length > 0 ? parsed.join(", ") : "nothing identified"}`);
      if (n.resolverNote) bits.push(`  Resolver said: ${n.resolverNote}`);
      if (n.note.trim()) bits.push(`  Rep's note: ${n.note.trim()}`);
      return bits.join("\n");
    })
    .join("\n\n");
}
