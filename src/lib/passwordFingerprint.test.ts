import { describe, it, expect, beforeEach } from "vitest";
import {
  makeFingerprint,
  checkFingerprint,
  saveFingerprint,
  loadFingerprint,
  clearFingerprint,
} from "./passwordFingerprint";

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

const now = new Date("2026-09-29T10:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe("offline sign-in fingerprint", () => {
  it("accepts the password it was made from", async () => {
    const fp = await makeFingerprint("team@primepipes.com", "Secret#1", now);
    expect(await checkFingerprint(fp, "team@primepipes.com", "Secret#1", days(1))).toBe("ok");
  });

  it("ignores email case and spaces", async () => {
    const fp = await makeFingerprint(" Team@PrimePipes.com ", "Secret#1", now);
    expect(await checkFingerprint(fp, "team@primepipes.com", "Secret#1", now)).toBe("ok");
  });

  it("refuses a wrong password, a near miss, or another email", async () => {
    const fp = await makeFingerprint("team@primepipes.com", "Secret#1", now);
    expect(await checkFingerprint(fp, "team@primepipes.com", "secret#1", now)).toBe("wrong");
    expect(await checkFingerprint(fp, "team@primepipes.com", "Secret#1 ", now)).toBe("wrong");
    expect(await checkFingerprint(fp, "team@primepipes.com", "", now)).toBe("wrong");
    expect(await checkFingerprint(fp, "other@primepipes.com", "Secret#1", now)).toBe("wrong");
  });

  it("stops working 30 days after the last online sign-in", async () => {
    const fp = await makeFingerprint("team@primepipes.com", "Secret#1", now);
    expect(await checkFingerprint(fp, "team@primepipes.com", "Secret#1", days(30))).toBe("ok");
    expect(await checkFingerprint(fp, "team@primepipes.com", "Secret#1", days(31))).toBe("expired");
  });

  it("treats a fingerprint dated in the future (clock moved back) as expired", async () => {
    const fp = await makeFingerprint("team@primepipes.com", "Secret#1", now);
    expect(await checkFingerprint(fp, "team@primepipes.com", "Secret#1", days(-2))).toBe("expired");
  });

  it("gives two fingerprints of the same password different salts", async () => {
    const a = await makeFingerprint("t@x.com", "pw", now);
    const b = await makeFingerprint("t@x.com", "pw", now);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it("never stores the password", async () => {
    saveFingerprint(await makeFingerprint("team@primepipes.com", "Secret#1", now));
    const raw = [...store.values()].join("");
    expect(raw).not.toContain("Secret#1");
    expect(loadFingerprint()?.email).toBe("team@primepipes.com");
  });

  it("reads junk as nothing, and can be cleared", async () => {
    store.set("primepipesOfflineSignInV1", "{oops");
    expect(loadFingerprint()).toBeNull();
    store.set("primepipesOfflineSignInV1", JSON.stringify({ v: 1, email: "x" }));
    expect(loadFingerprint()).toBeNull();
    saveFingerprint(await makeFingerprint("t@x.com", "pw", now));
    expect(loadFingerprint()).not.toBeNull();
    clearFingerprint();
    expect(loadFingerprint()).toBeNull();
  });
});
