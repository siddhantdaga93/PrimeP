import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  financialYearLabel,
  formatOfflineNumber,
  isOfflineSeries,
  peekOfflineNumber,
  takeOfflineNumber,
  loadDevice,
  saveDeviceCode,
  claimOfflineNumber,
  NoDeviceCodeError,
  newClientRef,
  type DeviceState,
} from "./offlineNumber";

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

beforeEach(() => store.clear());

// 12:00 IST on a given day.
const ist = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(Date.UTC(y, m - 1, d, h, min) - 330 * 60_000);

describe("financialYearLabel", () => {
  it("runs April to March in India time", () => {
    expect(financialYearLabel(ist(2026, 9, 29))).toBe("2026-27");
    expect(financialYearLabel(ist(2027, 3, 31, 23, 59))).toBe("2026-27");
    expect(financialYearLabel(ist(2027, 4, 1, 0, 0))).toBe("2027-28");
    expect(financialYearLabel(ist(2027, 1, 15))).toBe("2026-27");
  });

  it("uses India time, not the computer's zone — 1 Apr 00:30 IST is still 31 Mar in UTC", () => {
    expect(financialYearLabel(ist(2027, 4, 1, 0, 30))).toBe("2027-28");
  });

  it("wraps the century", () => {
    expect(financialYearLabel(ist(2099, 6, 1))).toBe("2099-00");
  });
});

describe("offline numbers", () => {
  const s: DeviceState = { code: "D3", counters: {} };

  it("have the normal shape with the device and count in the middle", () => {
    expect(formatOfflineNumber("PPF", "D3", 1, "2026-27")).toBe("PPF/D3-1/2026-27");
  });

  it("are recognised, including their revisions, and normal numbers aren't", () => {
    expect(isOfflineSeries("PPF/D3-1/2026-27")).toBe(true);
    expect(isOfflineSeries("PPF /D3-1/2026-27")).toBe(true); // the shape with a space, if one ever exists
    expect(isOfflineSeries("RISHI/D12-40/2026-27 REVISED 2")).toBe(true);
    expect(isOfflineSeries("PPF /64/2026-27")).toBe(false);
    expect(isOfflineSeries("PPF /64/2026-27 REVISED")).toBe(false);
    expect(isOfflineSeries("")).toBe(false);
  });

  it("peek doesn't use a number up; take does", () => {
    const now = ist(2026, 9, 29);
    expect(peekOfflineNumber(s, "PPF", now)).toBe("PPF/D3-1/2026-27");
    const a = takeOfflineNumber(s, "PPF", now);
    expect(a.number).toBe("PPF/D3-1/2026-27");
    const b = takeOfflineNumber(a.next, "PPF", now);
    expect(b.number).toBe("PPF/D3-2/2026-27");
    expect(peekOfflineNumber(b.next, "PPF", now)).toBe("PPF/D3-3/2026-27");
  });

  it("count each company and each financial year separately", () => {
    const now = ist(2026, 9, 29);
    const a = takeOfflineNumber(s, "PPF", now);
    const b = takeOfflineNumber(a.next, "RISHI", now);
    expect(b.number).toBe("RISHI/D3-1/2026-27");
    const c = takeOfflineNumber(b.next, "PPF", ist(2027, 4, 1));
    expect(c.number).toBe("PPF/D3-1/2027-28");
  });
});

describe("storage", () => {
  it("has no device until the database issues a code", async () => {
    expect(loadDevice()).toBeNull();
    await expect(claimOfflineNumber("PPF")).rejects.toBeInstanceOf(NoDeviceCodeError);
  });

  it("claims consecutive numbers and remembers them across reloads", async () => {
    saveDeviceCode("D5");
    const now = ist(2026, 9, 29);
    expect(await claimOfflineNumber("PPF", now)).toBe("PPF/D5-1/2026-27");
    expect(await claimOfflineNumber("PPF", now)).toBe("PPF/D5-2/2026-27");
    expect(loadDevice()).toEqual({ code: "D5", counters: { "PPF|2026-27": 2 } });
  });

  it("keeps counters when the same code is saved again, restarts for a new code", async () => {
    const now = ist(2026, 9, 29);
    saveDeviceCode("D5");
    await claimOfflineNumber("PPF", now);
    saveDeviceCode("D5");
    expect(await claimOfflineNumber("PPF", now)).toBe("PPF/D5-2/2026-27");
    saveDeviceCode("D9");
    expect(await claimOfflineNumber("PPF", now)).toBe("PPF/D9-1/2026-27");
  });

  it("ignores junk in storage", () => {
    store.set("primepipesDeviceV1", "{not json");
    expect(loadDevice()).toBeNull();
    store.set("primepipesDeviceV1", JSON.stringify({ code: "X", counters: {} }));
    expect(loadDevice()).toBeNull();
    store.set("primepipesDeviceV1", JSON.stringify({ code: "D1", counters: { a: -1 } }));
    expect(loadDevice()).toBeNull();
  });

  it("doesn't hand out a number it couldn't record", async () => {
    saveDeviceCode("D5");
    const setItem = localStorage.setItem;
    localStorage.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    try {
      await expect(claimOfflineNumber("PPF")).rejects.toThrow();
    } finally {
      localStorage.setItem = setItem;
    }
    expect(await claimOfflineNumber("PPF", ist(2026, 9, 29))).toBe("PPF/D5-1/2026-27");
  });

  describe("two tabs at the same instant", () => {
    let queue: Promise<unknown> = Promise.resolve();
    beforeEach(() => {
      // A stand-in for navigator.locks: one holder at a time, in order.
      vi.stubGlobal("navigator", {
        locks: {
          request: <T,>(_name: string, cb: () => Promise<T>) => {
            const run = queue.then(cb);
            queue = run.catch(() => undefined);
            return run;
          },
        },
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("get different numbers", async () => {
      saveDeviceCode("D2");
      const now = ist(2026, 9, 29);
      const got = await Promise.all([claimOfflineNumber("PPF", now), claimOfflineNumber("PPF", now)]);
      expect(new Set(got).size).toBe(2);
      expect(got.sort()).toEqual(["PPF/D2-1/2026-27", "PPF/D2-2/2026-27"]);
    });
  });
});

describe("newClientRef", () => {
  it("is a v4 uuid and unique", () => {
    const a = newClientRef();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newClientRef()).not.toBe(a);
  });
});
