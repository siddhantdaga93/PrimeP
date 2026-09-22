// Who is using this browser, and what that means for the quote's signatory.
//
// There is one shared team login, so Supabase auth says nothing about *which*
// rep is working. That identity lives separately (localStorage `primepipesRepV1`)
// and is what gets recorded as a quote's `created_by` and printed as its
// authorised signatory.
import type { Signatory } from "../state/quoteReducer";
import { resolvedSignatory, CUSTOM_TOKEN } from "../state/quoteReducer";

/**
 * Is this a rep name we can actually use?
 *
 * Catches two failures that look different but dead-end identically: no name
 * stored at all (fresh browser, cleared storage, private mode), and a name that
 * has since been removed from the signatory list. Either way the quote can't be
 * signed, and — since the editor has no signatory control — Generate is blocked
 * with nothing in the UI able to unblock it. Callers use this to force the
 * picker instead.
 */
export function isValidRep(name: string, signatories: string[]): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  return signatories.some((s) => s.trim() === trimmed);
}

/**
 * The signatory after the rep switches from `prevRep` to `nextRep`.
 *
 * Moves it only when the quote is unsigned, or signed by whoever was just
 * working. Anything else is left alone — the case that matters is opening a
 * colleague's archived quote and then switching reps, which must not silently
 * re-sign their quote as you. A hand-typed custom signatory is likewise
 * deliberate and never overwritten.
 */
export function signatoryAfterRepSwitch(
  prevRep: string,
  nextRep: string,
  current: Signatory
): Signatory {
  const signed = resolvedSignatory(current);
  const isUnsigned = signed === "";
  const isPreviousRep = signed !== "" && signed === prevRep.trim();

  if (isUnsigned || isPreviousRep) {
    return { choice: nextRep, custom: "" };
  }
  return current;
}

/**
 * The signatory to carry over when the in-progress draft is restored at page
 * load (a reload, "Relaunch to update" after a deploy, a tab left open across
 * a shift change) — the one moment that changes `state.signatory` without any
 * "switch rep" event for `signatoryAfterRepSwitch` to react to.
 *
 * The draft's signatory is whatever it was at the last autosave, however long
 * ago and by whoever was last using this device — on a shared computer that
 * can easily be someone else. Rather than assume it's still right, this
 * blanks it unless it already matches whoever's using the browser now; App.tsx
 * then fills a blank signatory from the current rep the same way it always
 * does. A hand-typed custom signatory is left alone either way — same
 * exception as signatoryAfterRepSwitch, since it was a deliberate choice for
 * this quote, not something inherited from whoever was last signed in.
 */
export function signatoryForRestoredDraft(restored: Signatory, currentRep: string): Signatory {
  if (restored.choice === CUSTOM_TOKEN) return restored;
  if (resolvedSignatory(restored) === currentRep.trim()) return restored;
  return { choice: "", custom: "" };
}
