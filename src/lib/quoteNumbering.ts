// The rules for a quote number, in one place and with no React in it.
//
// A number is PREFIX / SEQUENCE / YEAR, e.g. "RISHI/389/2026-27":
//   - the prefix belongs to the company and comes from the Company drop-down;
//   - the sequence is the only part a rep may ever choose, and only on a quote
//     nobody has been given yet;
//   - the year is the financial year;
//   - "REVISED" is added by the Revise button and nothing else.
//
// Once a quote has been generated its number and company are final: the
// customer may already hold the printout. Everything below exists so that the
// number on a quote can never disagree with its company, and so that a number
// is never used twice.
import type { CompanyKey } from "./companies";
import { isRevision } from "./revision";
import { financialYearLabel, isOfflineSeries } from "./offlineNumber";

/** What each company's numbers start with. */
export const COMPANY_PREFIX: Record<CompanyKey, string> = {
  PPF: "PPF",
  RISHI: "RISHI",
  PTEL: "PTEL",
};

/** Older Rishi quotes were numbered "RPPL/…", so both count as Rishi's own. */
const ACCEPTED_PREFIXES: Record<CompanyKey, string[]> = {
  PPF: ["PPF"],
  RISHI: ["RISHI", "RPPL"],
  PTEL: ["PTEL"],
};

export type ParsedNumber = {
  prefix: string;
  /** Null for an offline number ("RISHI/D3-1/…"), which has no plain sequence. */
  seq: number | null;
  /** The year as typed, if there is one. */
  fy: string | null;
  revised: boolean;
  offline: boolean;
};

// Same shape the database reads: letters, then any spaces or slashes, then digits.
const HEAD = /^\s*([A-Za-z]+)[\s/]*(\d+)/;
const PREFIX_ONLY = /^\s*([A-Za-z]+)/;

export function parseQuoteNumber(number: string): ParsedNumber | null {
  const text = number.trim();
  if (!text) return null;
  const offline = isOfflineSeries(text);
  const revised = isRevision(text);
  const p = PREFIX_ONLY.exec(text);
  if (!p) return null;
  const prefix = p[1].toUpperCase();
  if (offline) return { prefix, seq: null, fy: null, revised, offline };
  const h = HEAD.exec(text);
  if (!h) return null;
  const rest = text.slice(h[0].length).replace(/\s*REVISED.*$/i, "").replace(/^[\s/]+/, "").trim();
  return { prefix, seq: Number(h[2]), fy: rest || null, revised, offline };
}

/** Does this number start with the prefix of this company (or an older one of its)? */
export function numberMatchesCompany(number: string, company: CompanyKey): boolean {
  const p = parseQuoteNumber(number);
  return p !== null && ACCEPTED_PREFIXES[company].includes(p.prefix);
}

/** Every prefix a company's numbers have carried (Rishi's older ones say RPPL). */
export function companyPrefixes(company: CompanyKey): string[] {
  return ACCEPTED_PREFIXES[company];
}

export function buildQuoteNumber(company: CompanyKey, seq: number | string, fy: string): string {
  return `${COMPANY_PREFIX[company]}/${seq}/${fy}`;
}

/**
 * Switching company on a quote nobody has been given yet: a number the rep
 * set follows the new company ("PPF/587/2026-27" becomes "RISHI/587/2026-27").
 * Anything else — a revision, an offline number, a number that isn't in the
 * company's own shape — is left exactly as it is.
 */
export function retargetNumber(number: string, from: CompanyKey, to: CompanyKey): string {
  if (!number.trim() || from === to) return number;
  const p = parseQuoteNumber(number);
  if (!p || p.offline || p.revised || p.seq === null || !p.fy) return number;
  if (p.prefix !== COMPANY_PREFIX[from]) return number;
  return buildQuoteNumber(to, p.seq, p.fy);
}

/** The first year of a financial year as people write it: 2026-27, 2026/27, 26-27, 202627, 2026. */
export function fyStartYear(fy: string | null): number | null {
  if (!fy) return null;
  const digits = fy.replace(/\D/g, "");
  if (digits.length >= 4 && digits.startsWith("20")) return Number(digits.slice(0, 4));
  if (digits.length >= 2) return 2000 + Number(digits.slice(0, 2));
  return null;
}

export function currentFy(now: Date = new Date()): string {
  return financialYearLabel(now);
}

// --- who is allowed to change the number -----------------------------------

export type IdentityState = {
  /** The quote already has a record in Past quotes. */
  savedQuoteId: string | null;
  /** Generated while offline and waiting to upload. */
  queued: boolean;
  /** What the editor was opened for. */
  intent: "edit" | "revise" | "duplicate" | null;
};

/**
 * True once the quote's number and company can no longer change: it has been
 * generated (saved, or waiting to upload), or it is a revision, whose number
 * is its original's plus REVISED. A new quote and a duplicate are free.
 */
export function identityIsFinal(s: IdentityState): boolean {
  return Boolean(s.savedQuoteId) || s.queued || s.intent === "revise";
}

/** Why the Company drop-down is held still, for the rep. */
export function companyLockedReason(intent: IdentityState["intent"]): string {
  return intent === "revise"
    ? "A revision stays with the company of the quote it revises."
    : "A saved quote keeps its company and number.";
}

/**
 * A draft restored after a refresh may carry a number from a quote that
 * wasn't saved (a failed Generate, a typed one). If it no longer fits the
 * company on screen, drop it so Generate takes the next free number instead.
 */
export function numberForRestoredDraft(
  number: string,
  company: CompanyKey,
  saved: { savedQuoteId: string | null }
): string {
  if (!number.trim() || saved.savedQuoteId) return number;
  const p = parseQuoteNumber(number);
  if (!p) return "";
  if (p.offline || p.revised) return number;
  return numberMatchesCompany(number, company) ? number : "";
}

// --- checking a number the rep chose ---------------------------------------

/** How many numbers ahead of the next one counts as a big jump worth a loud warning. */
export const BIG_SKIP = 5;

export type NumberCheck =
  /** Nothing was typed: the next free number is taken at Generate. */
  | { kind: "auto" }
  /** The same as the suggestion. */
  | { kind: "ok" }
  /** Not a usable number. */
  | { kind: "invalid" }
  /** The number's prefix belongs to another company. */
  | { kind: "mismatch"; suggested: string }
  /** That sequence already belongs to another quote. */
  | { kind: "used"; usedBy: string; suggested: string; seq: number }
  /** Ahead of the next number: it would skip these. */
  | { kind: "skip"; skipped: number; big: boolean; suggested: string; seq: number }
  /** Behind the next number: it fills a gap. */
  | { kind: "gap"; suggested: string; seq: number };

/**
 * Compare a number the rep chose with what the database says comes next, and
 * with the numbers already issued for that sequence.
 *
 * `sameSequence` is every existing number carrying the typed sequence, in
 * whatever spelling; those from another financial year don't count.
 */
export function checkChosenNumber(args: {
  company: CompanyKey;
  typedNumber: string;
  suggestedNumber: string;
  sameSequence: string[];
}): NumberCheck {
  const { company, typedNumber, suggestedNumber, sameSequence } = args;
  if (!typedNumber.trim()) return { kind: "auto" };
  const typed = parseQuoteNumber(typedNumber);
  if (!typed || typed.seq === null || typed.seq < 1) return { kind: "invalid" };
  if (!numberMatchesCompany(typedNumber, company)) return { kind: "mismatch", suggested: suggestedNumber };
  const next = parseQuoteNumber(suggestedNumber);
  const targetYear = fyStartYear(typed.fy) ?? fyStartYear(next?.fy ?? null);

  const clash = sameSequence.find((n) => {
    const p = parseQuoteNumber(n);
    if (!p || p.seq !== typed.seq || p.offline) return false;
    if (!ACCEPTED_PREFIXES[company].includes(p.prefix)) return false;
    const year = fyStartYear(p.fy);
    return year === null || targetYear === null || year === targetYear;
  });
  if (clash) {
    return { kind: "used", usedBy: clash, suggested: suggestedNumber, seq: typed.seq };
  }
  if (!next || next.seq === null) return { kind: "ok" }; // no suggestion to compare with
  if (typed.seq === next.seq) return { kind: "ok" };
  if (typed.seq > next.seq) {
    const skipped = typed.seq - next.seq;
    return { kind: "skip", skipped, big: skipped > BIG_SKIP, suggested: suggestedNumber, seq: typed.seq };
  }
  return { kind: "gap", suggested: suggestedNumber, seq: typed.seq };
}
