// How each form field tidies what a rep types, and what counts as valid.
//
// Two different jobs live here, kept apart on purpose:
//
//  - *Typing behaviour* (`formatTyped`): runs on every keystroke and paste, so a
//    pincode can't hold a letter and a name starts with a capital without the
//    rep having to think about either.
//  - *Validation* (`mobileProblem` and friends): runs at Generate and drives the
//    inline hints. Typing behaviour makes most bad input impossible, but not
//    all of it — "98765" is all digits and still not a mobile number — and text
//    that arrives some other way (autofill, an AI-read enquiry, an old quote)
//    never passed through the keyboard at all.
//
// Capitalisation is a *starting point*, never a lock (see `formatTyped`): it only
// ever raises a letter the rep just typed, so text they have already written or
// deliberately lowercased is left alone.

export type FieldMode =
  /** Each word starts with a capital — names, addresses, places. */
  | "words"
  /** Each sentence starts with a capital — free-text notes. */
  | "sentence"
  /** Everything capitals — the terms & conditions, which all print that way. */
  | "upper"
  | "pincode"
  | "mobile"
  | "gst"
  | "date";

/** A single character the rep just deleted, remembered for one keystroke. */
export type Deletion = { at: number; char: string };

// --- what changed between two values --------------------------------------

/**
 * The smallest edit that turns `prev` into `next`: what was removed, what went
 * in, and where.
 *
 * `caret` is where the browser left the caret after the edit, which for typing,
 * pasting and deleting is always the end of what changed — so everything after
 * it is known to be untouched. That matters when text was selected and typed
 * over: comparing the two strings alone can't tell "replaced 'Mumbai' with 'i'"
 * from "deleted 'Mumba'", since both leave the same result.
 */
function diff(prev: string, next: string, caret?: number) {
  const prefixLen = (limit: number) => {
    let n = 0;
    while (n < limit && prev[n] === next[n]) n++;
    return n;
  };

  let at: number;
  let tail: number;
  if (caret !== undefined && caret <= next.length && prev.endsWith(next.slice(caret))) {
    tail = next.length - caret;
    at = prefixLen(Math.min(prev.length, next.length) - tail);
  } else {
    at = prefixLen(Math.min(prev.length, next.length));
    tail = 0;
    const room = Math.min(prev.length, next.length) - at;
    while (tail < room && prev[prev.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  }
  return {
    at,
    removed: prev.slice(at, prev.length - tail),
    inserted: next.slice(at, next.length - tail),
  };
}

/** Set when `next` is `prev` with exactly one character removed, else null. */
export function deletionOf(prev: string, next: string, caret?: number): Deletion | null {
  const { at, removed, inserted } = diff(prev, next, caret);
  return removed.length === 1 && inserted === "" ? { at, char: removed } : null;
}

// --- capitalisation as you type -------------------------------------------

/**
 * True when the rep put the lowercase form of a letter exactly where a capital
 * was — either by typing over it, or by backspacing it and retyping. Either way
 * that's a deliberate choice ("opp.", "eCommerce"), and the next keystroke must
 * not undo it.
 */
function loweredOnPurpose(
  removed: string,
  inserted: string,
  at: number,
  justDeleted: Deletion | null
): boolean {
  if (inserted.length !== 1) return false;
  const replaced = removed.length === 1 ? removed : justDeleted?.at === at ? justDeleted.char : "";
  return replaced !== "" && replaced !== inserted && replaced.toLowerCase() === inserted;
}

function capitaliseTyped(
  prev: string,
  next: string,
  justDeleted: Deletion | null,
  caret: number | undefined,
  startsUnit: (text: string, i: number) => boolean
): string {
  const { at, removed, inserted } = diff(prev, next, caret);
  if (!inserted || loweredOnPurpose(removed, inserted, at, justDeleted)) return next;

  // Only the characters just typed or pasted are candidates — everything the
  // rep already had is left exactly as it was.
  const chars = next.split("");
  for (let i = at; i < at + inserted.length; i++) {
    const upper = chars[i].toUpperCase();
    // `length === 1` skips letters whose capital is longer (ß → SS).
    if (upper.length === 1 && upper !== chars[i] && startsUnit(next, i)) chars[i] = upper;
  }
  return chars.join("");
}

const startsWord = (text: string, i: number) => i === 0 || /[\s(/-]/.test(text[i - 1]);

/** Start of the text, or after ". " / "! " / "? " / a line break. */
function startsSentence(text: string, i: number): boolean {
  if (i === 0) return true;
  if (!/\s/.test(text[i - 1])) return false;
  let j = i - 1;
  let sawBreak = false;
  while (j >= 0 && /\s/.test(text[j])) {
    if (text[j] === "\n") sawBreak = true;
    j--;
  }
  return j < 0 || sawBreak || /[.!?]/.test(text[j]);
}

// --- digits, mobile, GST ---------------------------------------------------

const digitsOnly = (v: string) => v.replace(/\D/g, "");

/** Pincode: six digits, nothing else. */
export function cleanPincode(v: string): string {
  return digitsOnly(v).slice(0, 6);
}

/**
 * Mobile: the ten digits. Spaces and dashes are dropped, and a "+91" or leading
 * "0" — how numbers are routinely copied out of WhatsApp and phone contacts —
 * is dropped too, so a pasted number lands ready to use.
 */
export function cleanMobile(v: string): string {
  let d = digitsOnly(v);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
}

/** GSTIN: 15 letters and digits, always printed in capitals. */
export function cleanGst(v: string): string {
  return v.replace(/[^0-9a-z]/gi, "").toUpperCase().slice(0, 15);
}

/** A dd.mm.yyyy date, typed: digits and dots only. */
export function cleanDate(v: string): string {
  return v.replace(/[^0-9.]/g, "").slice(0, 10);
}

/**
 * What to store after the rep changes a field from `prev` to `raw`.
 *
 * `justDeleted` is what the previous keystroke removed, if it removed a single
 * character; it's what lets "backspace the capital, type the lowercase" stick.
 * `caret` is the caret position after the edit, when known — see `diff`.
 */
export function formatTyped(
  mode: FieldMode,
  prev: string,
  raw: string,
  justDeleted: Deletion | null = null,
  caret?: number
): string {
  switch (mode) {
    case "words":
      return capitaliseTyped(prev, raw, justDeleted, caret, startsWord);
    case "sentence":
      return capitaliseTyped(prev, raw, justDeleted, caret, startsSentence);
    case "upper":
      return raw.toUpperCase();
    case "pincode":
      return cleanPincode(raw);
    case "mobile":
      return cleanMobile(raw);
    case "gst":
      return cleanGst(raw);
    case "date":
      return cleanDate(raw);
  }
}

/**
 * Where the caret belongs once `raw` (with the caret at `caret`) has been
 * rewritten — otherwise editing the middle of a value throws the caret to the
 * end, because the browser resets it whenever the stored text differs from what
 * was typed.
 */
export function caretAfter(mode: FieldMode, raw: string, caret: number): number {
  // The capitalising modes only ever swap a letter for its capital.
  if (mode === "words" || mode === "sentence") return caret;
  return formatTyped(mode, "", raw.slice(0, caret)).length;
}

// --- validation ------------------------------------------------------------
//
// Each returns the sentence to show the rep, or null when the value is fine.
// A blank optional field is fine — "optional" means it may be left out, not
// that it may be left half-written.

export function pincodeProblem(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (/^[1-9]\d{5}$/.test(t)) return null;
  // Say which rule was broken — "must be 6 digits" is no help to someone who typed six.
  return /^\d{6}$/.test(t) ? "Pincode can't start with 0" : "Pincode must be 6 digits";
}

export function mobileProblem(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (/^[6-9]\d{9}$/.test(t)) return null;
  return /^\d{10}$/.test(t) ? "Mobile numbers start with 6, 7, 8 or 9" : "Mobile must be 10 digits";
}

export function gstProblem(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(t)) return null;
  return t.length === 15
    ? "GST number isn't in the right format, e.g. 29ABCDE1234F1Z5"
    : "GST number must be 15 characters";
}

/** A real calendar date written dd.mm.yyyy. Unlike the rest, blank is not fine: a quote always has a date. */
export function dateProblem(v: string): string | null {
  const t = v.trim();
  if (!t) return "Date is missing";
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
  const ok =
    m !== null &&
    (() => {
      const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
      const real = new Date(y, mo - 1, d);
      return real.getFullYear() === y && real.getMonth() === mo - 1 && real.getDate() === d;
    })();
  return ok ? null : "Date must be dd.mm.yyyy";
}
