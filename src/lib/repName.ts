// Who is using this browser, and what that means for the quote's signatory.
//
// There is one shared team login, so Supabase auth says nothing about *which*
// rep is working. That identity lives separately (localStorage `primepipesRepV1`)
// and is what gets recorded as a quote's `created_by` and printed as its
// authorised signatory.
import type { Signatory } from "../state/quoteReducer";
import { resolvedSignatory } from "../state/quoteReducer";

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
