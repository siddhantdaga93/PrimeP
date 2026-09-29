// Quote numbers for quotes made while Supabase can't be reached.
//
// Normal numbers come from the database (next_quote_number), which is what
// stops two reps issuing the same one. Offline there's nobody to ask — and a
// number, once printed, can never change, because the customer already has it.
// So each browser gets its own series, the way a shop's tills each number
// their own receipts: `PPF /D3-1/2026-27` is device D3's first offline Prime
// quote of 2026-27. Two devices can never produce the same number, and the
// main series never sees these (its counter only reads purely numeric middles).
//
// The device code is issued by the database at an online sign-in and stored
// with the counters. If storage is cleared, both go together and the next
// online sign-in issues a brand-new code — so a counter can never restart on a
// code that has already been used.

const DEVICE_KEY = "primepipesDeviceV1";
const LOCK_NAME = "pp-offline-number";

export type DeviceState = {
  code: string;
  /** Last number used, per `${company}|${fy}`. */
  counters: Record<string, number>;
};

/** Financial year of a moment, in India time: April to March, e.g. "2026-27". */
export function financialYearLabel(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
  }).formatToParts(d);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function formatOfflineNumber(company: string, deviceCode: string, k: number, fy: string): string {
  return `${company} /${deviceCode}-${k}/${fy}`;
}

/** True for a number from a device's offline series (and its revisions). */
export function isOfflineSeries(quoteNumber: string): boolean {
  return /\/\s*D\d+-\d+\s*\//.test(quoteNumber);
}

function counterKey(company: string, fy: string): string {
  return `${company}|${fy}`;
}

/** The number the next offline quote would get, without using it up. */
export function peekOfflineNumber(s: DeviceState, company: string, now: Date): string {
  const fy = financialYearLabel(now);
  return formatOfflineNumber(company, s.code, (s.counters[counterKey(company, fy)] ?? 0) + 1, fy);
}

/** Use up the next offline number. Pure: returns the new state to store. */
export function takeOfflineNumber(
  s: DeviceState,
  company: string,
  now: Date
): { number: string; next: DeviceState } {
  const fy = financialYearLabel(now);
  const key = counterKey(company, fy);
  const k = (s.counters[key] ?? 0) + 1;
  return {
    number: formatOfflineNumber(company, s.code, k, fy),
    next: { code: s.code, counters: { ...s.counters, [key]: k } },
  };
}

// --- storage ----------------------------------------------------------------

function looksLikeDevice(x: unknown): x is DeviceState {
  const d = x as DeviceState | null;
  return Boolean(
    d &&
      typeof d === "object" &&
      typeof d.code === "string" &&
      /^D\d+$/.test(d.code) &&
      d.counters &&
      typeof d.counters === "object" &&
      Object.values(d.counters).every((n) => Number.isInteger(n) && n >= 0)
  );
}

export function loadDevice(): DeviceState | null {
  try {
    const raw = localStorage.getItem(DEVICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return looksLikeDevice(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeDevice(s: DeviceState): void {
  localStorage.setItem(DEVICE_KEY, JSON.stringify(s));
}

/**
 * Keep the code the database issued. Counters carry over only for the same
 * code — a different code is a different series starting at 1.
 */
export function saveDeviceCode(code: string): void {
  const current = loadDevice();
  if (current?.code === code) return;
  try {
    writeDevice({ code, counters: {} });
  } catch {
    /* private mode — offline numbering just won't be available */
  }
}

type LockManagerLike = {
  request<T>(name: string, cb: () => Promise<T>): Promise<T>;
};

function lockManager(): LockManagerLike | null {
  const nav = typeof navigator !== "undefined" ? (navigator as unknown as { locks?: LockManagerLike }) : null;
  return nav?.locks ?? null;
}

/** Thrown when this browser has never been given a device code. */
export class NoDeviceCodeError extends Error {
  constructor() {
    super(
      "This computer doesn't have an offline number series yet. It gets one automatically the " +
        "next time it's signed in while the server is reachable."
    );
    this.name = "NoDeviceCodeError";
  }
}

/**
 * Use up the next offline number for `company`.
 *
 * Read-and-increment happens under a browser lock, so two tabs generating at
 * the same instant get consecutive numbers rather than the same one. Browsers
 * without the Locks API (Safari before 15.4) do it unlocked — still correct for
 * the one-tab case, which is all those machines realistically run.
 */
export async function claimOfflineNumber(company: string, now: Date = new Date()): Promise<string> {
  const run = async () => {
    const s = loadDevice();
    if (!s) throw new NoDeviceCodeError();
    const { number, next } = takeOfflineNumber(s, company, now);
    writeDevice(next); // throws on a full/blocked storage: the number isn't handed out
    return number;
  };
  const locks = lockManager();
  return locks ? locks.request(LOCK_NAME, run) : run();
}

/** A random id for a quote's `client_ref`. */
export function newClientRef(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  c!.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
