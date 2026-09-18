// "Is what's on screen exactly what was generated?"
//
// The preview only offers Save as PDF / Print for a quote that has been through
// Generate — Generate is what files it in Past quotes, and a rep who printed
// straight from a preview they'd reached with "→ Preview" was sending out
// quotes that never reached the archive. Any edit after Generate (in the
// editor, or inline in the preview) means the printout would no longer match
// the archive, so it has to be generated again first.
//
// Compared as a key-sorted serialisation rather than by reference or plain
// JSON.stringify: the reducer rebuilds objects on every change, and objects
// restored from the database can carry their keys in a different order from
// ones built in the editor, so neither identity nor raw stringify would say
// "same quote" for two quotes that print identically.
import type { PersistedQuote } from "../state/quoteReducer";

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = stable((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function quoteSnapshot(quote: PersistedQuote): string {
  return JSON.stringify(stable(quote));
}
