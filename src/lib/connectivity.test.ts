import { describe, it, expect } from "vitest";
import { isUnreachable, isAuthProblem, ServerError, TimeoutError, withTimeout, probeServer } from "./connectivity";

describe("isUnreachable", () => {
  it.each([
    ["Chrome", new TypeError("Failed to fetch")],
    ["Firefox", new TypeError("NetworkError when attempting to fetch resource.")],
    ["Safari", new TypeError("Load failed")],
    ["Node", new TypeError("fetch failed")],
    ["supabase-js wrapped", new Error("TypeError: Failed to fetch")],
    ["timeout", new TimeoutError()],
  ])("counts a %s network failure", (_, err) => {
    expect(isUnreachable(err)).toBe(true);
  });

  it("counts supabase Auth's retryable fetch error", () => {
    const err = Object.assign(new Error("Failed to fetch"), { name: "AuthRetryableFetchError", status: 0 });
    expect(isUnreachable(err)).toBe(true);
  });

  it.each([0, 408, 502, 503, 504, 520, 522, 524, 530])("counts status %i", (status) => {
    expect(isUnreachable(new ServerError("gateway", status))).toBe(true);
  });

  it.each([400, 401, 403, 404, 409, 500])("does not count status %i — the server answered", (status) => {
    expect(isUnreachable(new ServerError("Failed to fetch something", status))).toBe(false);
  });

  it("does not count a duplicate number or a wrong password", () => {
    expect(isUnreachable(new ServerError("duplicate key", 409, "23505"))).toBe(false);
    expect(isUnreachable(Object.assign(new Error("Invalid login credentials"), { status: 400 }))).toBe(false);
    expect(isUnreachable(new Error("Quote number is already used"))).toBe(false);
  });

  it("ignores nothing-at-all", () => {
    expect(isUnreachable(null)).toBe(false);
    expect(isUnreachable(undefined)).toBe(false);
    expect(isUnreachable("Failed to fetch")).toBe(false);
  });
});

describe("withTimeout", () => {
  it("passes the answer through", async () => {
    await expect(withTimeout(() => Promise.resolve(7), 50)).resolves.toBe(7);
  });

  it("passes a failure through", async () => {
    await expect(withTimeout(() => Promise.reject(new Error("no")), 50)).rejects.toThrow("no");
  });

  it("gives up on a call that never answers", async () => {
    await expect(withTimeout(() => new Promise(() => {}), 20)).rejects.toBeInstanceOf(TimeoutError);
  });
});

describe("probeServer", () => {
  const ok = (status: number) => (() => Promise.resolve(new Response(null, { status }))) as typeof fetch;

  it("is true when the health check answers OK", async () => {
    expect(await probeServer("https://x.supabase.co/", "k", 50, ok(200))).toBe(true);
  });

  it("is false for a gateway error, a network error, a hang, or no URL", async () => {
    expect(await probeServer("https://x", "k", 50, ok(503))).toBe(false);
    expect(await probeServer("https://x", "k", 50, (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch)).toBe(false);
    expect(await probeServer("https://x", "k", 20, (() => new Promise(() => {})) as typeof fetch)).toBe(false);
    expect(await probeServer("", "k", 50, ok(200))).toBe(false);
  });

  it("calls the Auth health endpoint with the key", async () => {
    let seen: [string, RequestInit | undefined] = ["", undefined];
    const spy = ((u: string, init?: RequestInit) => {
      seen = [u, init];
      return Promise.resolve(new Response(null, { status: 200 }));
    }) as unknown as typeof fetch;
    await probeServer("https://x.supabase.co/", "pk", 50, spy);
    expect(seen[0]).toBe("https://x.supabase.co/auth/v1/health");
    expect((seen[1]?.headers as Record<string, string>).apikey).toBe("pk");
  });
});

describe("isAuthProblem", () => {
  it("spots an expired or missing session", () => {
    expect(isAuthProblem(new ServerError("JWT expired", 401, "PGRST301"))).toBe(true);
    expect(isAuthProblem(new Error("JWT expired"))).toBe(true);
    expect(isAuthProblem(new ServerError("nope", 401))).toBe(true);
  });
  it("leaves everything else alone", () => {
    expect(isAuthProblem(new ServerError("duplicate", 409, "23505"))).toBe(false);
    expect(isAuthProblem(new TypeError("Failed to fetch"))).toBe(false);
    expect(isAuthProblem(null)).toBe(false);
  });
});
