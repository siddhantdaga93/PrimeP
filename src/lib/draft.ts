// Autosave the in-progress quote so a refresh / accidental close never loses work.
// Stored in localStorage (per device); config is never persisted (loaded fresh).
import type { PersistedQuote } from "../state/quoteReducer";

const KEY = "quoteDraftV1";

export function saveDraft(quote: PersistedQuote): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(quote));
  } catch {
    /* ignore quota / private-mode errors */
  }
}

export function loadDraft(): PersistedQuote | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedQuote;
    // Minimal shape check so a corrupt/old draft can't crash the app.
    if (!parsed || !parsed.customer || !Array.isArray(parsed.lines)) return null;
    return parsed;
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

/** True if a draft holds anything worth restoring (a name or any line). */
export function draftHasContent(d: PersistedQuote | null): boolean {
  if (!d) return false;
  return d.customer.name.trim().length > 0 || d.lines.length > 0;
}
