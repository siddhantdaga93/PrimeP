// Matching what a rep types in Customer Name against the customer list.
//
// The whole list is held in the browser (a few thousand names at most), so this
// runs on every keystroke with no network in the way — which is what lets the
// suggestions start early and still feel instant.
//
// Names are compared the way reps think of them, not character for character:
//  - capitals don't matter (everything prints in capitals anyway);
//  - a leading "M/S" is ignored — the printed quote adds its own, and some
//    people type it out of habit;
//  - punctuation and spacing don't matter: "A.B.C. TRADERS", "ABC TRADERS" and
//    "A B C TRADERS" are all found by "abc".
import type { SavedCustomer } from "./customerHistory";

/**
 * Suggestions start at two typed characters.
 *
 * The usual "three letters" rule exists to spare a server a query per
 * keystroke and to keep a huge result set from flooding the list. Neither
 * applies here: the list is local, and ranking puts names that *start* with
 * the text first. Two letters of a firm name ("SH", "JA") already narrow a few
 * thousand customers to a useful handful at the top, and saves the rep a
 * keystroke on every quote. One letter is too little — it would match most of
 * the list and throw a menu over the form on the very first keypress.
 */
export const MIN_QUERY_CHARS = 2;

/** Enough to scan at a glance; more means the rep should keep typing. */
export const MAX_SUGGESTIONS = 8;

/**
 * "M/S" (or "Messrs") in front of a name. The printed quote adds its own "M/S"
 * before the customer name, so it's never part of the name itself.
 */
export const MS_PREFIX = /^\s*(M\s*\/\s*S\.?|MESSRS\.?)(\s+|$)/i;
/** Joined up rather than split on: "A.B.C." is one word, "O'NEIL" too. */
const JOINER = /[.'’`]/;
const ALNUM = /[A-Za-z0-9]/;

/** Letters and digits only, in capitals, without a leading M/S — the form names are compared in. */
export function compactName(s: string): string {
  return s.replace(MS_PREFIX, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

type Indexed<T> = {
  item: T;
  /** Name in compact form. */
  compact: string;
  /** Where each compact character sits in the original name — for highlighting. */
  origin: number[];
  /** Compact offsets at which a word starts. */
  wordStarts: number[];
  /** Tie-breakers, precomputed so sorting a few thousand rows stays cheap. */
  sortName: string;
  sortCity: string;
};

type NameAndCity = { name: string; city?: string };

function indexOne<T>(item: T, pick: (t: T) => NameAndCity): Indexed<T> {
  const { name, city = "" } = pick(item);
  const skip = MS_PREFIX.exec(name)?.[0].length ?? 0;
  let compact = "";
  const origin: number[] = [];
  const wordStarts: number[] = [];
  let atBoundary = true;
  for (let i = skip; i < name.length; i++) {
    const ch = name[i];
    if (ALNUM.test(ch)) {
      if (atBoundary) wordStarts.push(compact.length);
      compact += ch.toUpperCase();
      origin.push(i);
      atBoundary = false;
    } else if (!JOINER.test(ch)) {
      atBoundary = true;
    }
  }
  return {
    item,
    compact,
    origin,
    wordStarts,
    // As shown (spaces kept), so the order reads alphabetically on screen.
    sortName: name.slice(skip).replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim().toUpperCase(),
    sortCity: compactName(city),
  };
}

export type CustomerIndex<T> = Indexed<T>[];

/**
 * Prepare a list for searching. Do this once per list (useMemo), not per
 * keystroke. `pick` says where each item keeps its name and city.
 */
export function indexCustomers<T>(
  items: readonly T[],
  pick: (t: T) => NameAndCity
): CustomerIndex<T> {
  return items.map((item) => indexOne(item, pick)).filter((e) => e.compact !== "");
}

/**
 * How a name matched, best first:
 *   0  the name starts with the text          "sha"     → SHARMA TRADERS
 *   1  a later word starts with the text      "trad"    → SHARMA TRADERS
 *   2  every typed word starts a word in it   "sha tra" → SHARMA PIPE TRADERS
 *   3  the text appears anywhere              "arma"    → SHARMA TRADERS
 */
export type MatchTier = 0 | 1 | 2 | 3;

export type CustomerMatch<T> = {
  item: T;
  tier: MatchTier;
  /** [start, end) ranges of the original name to show in bold. */
  ranges: [number, number][];
};

function toRange(e: Indexed<unknown>, from: number, len: number): [number, number] {
  return [e.origin[from], e.origin[from + len - 1] + 1];
}

function matchOne<T>(e: Indexed<T>, q: string, words: string[]): CustomerMatch<T> | null {
  if (e.compact.startsWith(q)) return { item: e.item, tier: 0, ranges: [toRange(e, 0, q.length)] };

  for (const s of e.wordStarts) {
    if (s > 0 && e.compact.startsWith(q, s)) {
      return { item: e.item, tier: 1, ranges: [toRange(e, s, q.length)] };
    }
  }

  if (words.length > 1) {
    const ranges: [number, number][] = [];
    const every = words.every((w) => {
      const s = e.wordStarts.find((start) => e.compact.startsWith(w, start));
      if (s === undefined) return false;
      ranges.push(toRange(e, s, w.length));
      return true;
    });
    if (every) return { item: e.item, tier: 2, ranges: mergeRanges(ranges) };
  }

  const at = e.compact.indexOf(q);
  if (at >= 0) return { item: e.item, tier: 3, ranges: [toRange(e, at, q.length)] };
  return null;
}

function mergeRanges(ranges: [number, number][]): [number, number][] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** The typed text in compact form, and its separate words (for tier 2). */
function parseQuery(query: string): { q: string; words: string[] } {
  const stripped = query.replace(MS_PREFIX, "");
  const words = stripped
    .split(/[^A-Za-z0-9.'’`]+/)
    .map(compactName)
    .filter(Boolean);
  return { q: compactName(stripped), words };
}

/** True once enough has been typed to start suggesting. */
export function isSearchable(query: string): boolean {
  return parseQuery(query).q.length >= MIN_QUERY_CHARS;
}

// Numbers in order ("SHOP 2" before "SHOP 10"), as a person would sort them.
const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export type SearchResult<T> = {
  matches: CustomerMatch<T>[];
  /** How many matched in all — more than `matches.length` means "keep typing". */
  total: number;
};

/**
 * The best matches for what's typed, or nothing below MIN_QUERY_CHARS.
 * Within a tier: an exact name first, then alphabetical by name, then city — so
 * the same firm in two cities sits together and the order never jumps around
 * between keystrokes.
 */
export function searchCustomers<T>(
  index: CustomerIndex<T>,
  query: string,
  limit = MAX_SUGGESTIONS
): SearchResult<T> {
  const { q, words } = parseQuery(query);
  if (q.length < MIN_QUERY_CHARS) return { matches: [], total: 0 };

  const found: { m: CustomerMatch<T>; e: Indexed<T> }[] = [];
  for (const e of index) {
    const m = matchOne(e, q, words);
    if (m) found.push({ m, e });
  }
  found.sort(
    (a, b) =>
      a.m.tier - b.m.tier ||
      Number(b.e.compact === q) - Number(a.e.compact === q) ||
      byName.compare(a.e.sortName, b.e.sortName) ||
      byName.compare(a.e.sortCity, b.e.sortCity)
  );
  return { matches: found.slice(0, limit).map((f) => f.m), total: found.length };
}

// --- one list from two sources ---------------------------------------------

/** Where a suggestion came from: the shared database, or this browser's past quotes. */
export type CustomerSource = "directory" | "history";

export type CustomerCandidate = {
  key: string;
  source: CustomerSource;
  customer: SavedCustomer;
};

const candidateKey = (c: SavedCustomer) => `${compactName(c.name)}|${compactName(c.city)}`;

/**
 * The shared directory first, plus any customer this browser has quoted before
 * that isn't in it yet — so nothing reps relied on before the directory existed
 * disappears, and before the directory is set up (or when it can't be reached)
 * the suggestions are exactly the past-quote ones.
 *
 * A past-quote customer is left out when the directory already has that name
 * in the same city, or when it has no city and the directory has that name at
 * all — the directory's copy is the one to trust.
 */
export function customerCandidates(
  directory: readonly (SavedCustomer & { id?: string })[],
  history: readonly SavedCustomer[]
): CustomerCandidate[] {
  const out: CustomerCandidate[] = [];
  const keys = new Set<string>();
  const names = new Set<string>();
  for (const c of directory) {
    const key = candidateKey(c);
    out.push({ key: c.id ? `db:${c.id}` : `db:${key}`, source: "directory", customer: c });
    keys.add(key);
    names.add(compactName(c.name));
  }
  for (const c of history) {
    const key = candidateKey(c);
    if (keys.has(key)) continue;
    if (!compactName(c.city) && names.has(compactName(c.name))) continue;
    keys.add(key);
    out.push({ key: `local:${key}`, source: "history", customer: c });
  }
  return out;
}
