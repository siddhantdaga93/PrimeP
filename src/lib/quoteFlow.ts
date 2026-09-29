// The rules of moving a quote through Edit → Review → Done, kept free of React
// so they can be tested on their own.

export type Step = "edit" | "review" | "done";

/**
 * Why the editor is holding a quote that already exists somewhere, so it can
 * say in one line what Generate is about to do with it.
 */
export type EditIntent =
  /** Correcting a saved quote — Generate saves over the same record. */
  | { kind: "edit"; quoteNumber: string }
  /** Re-issuing dated today, as a new record — see revision.ts. */
  | { kind: "revise" }
  /** A copy of another quote, filed as a brand new one. */
  | { kind: "duplicate"; from: string };

/** "queued" = generated while offline: kept on this computer, waiting to upload. */
export type SaveState = "idle" | "saving" | "saved" | "queued" | "error" | "conflict";

/**
 * Does "+ New quote" need to ask before clearing the screen?
 *
 * Only when something would be lost: a quote that's untouched, or exactly as
 * last generated and safely saved (including one just opened from Past
 * quotes), is cleared straight away. Anything else — never generated, changed
 * since, or its save failed — asks first.
 */
export function newQuoteNeedsConfirm(args: {
  untouched: boolean;
  isGenerated: boolean;
  saveState: SaveState;
}): boolean {
  if (args.untouched) return false;
  if (args.isGenerated && args.saveState !== "error" && args.saveState !== "conflict") {
    return false;
  }
  return true;
}

/** Screens a refresh may put the rep back on. The enquiry and trading screens
 * hold input that isn't saved anywhere, so a refresh there lands on the editor. */
export type RestorableMode = "edit" | "preview" | "quotes" | "customers";

export function restorableMode(mode: string | undefined): RestorableMode {
  return mode === "preview" || mode === "quotes" || mode === "customers" ? mode : "edit";
}
