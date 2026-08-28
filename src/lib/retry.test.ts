// The rule that matters most here: a promise that RESOLVES is never retried,
// even when the value it resolves to represents a failure. supabase-js resolves
// with { error } on bad credentials, and retrying a wrong password would burn
// the auth rate limit while never succeeding.
import { describe, it, expect, vi } from "vitest";
import { callWithTimeout, retryOnNoAnswer } from "./retry";

const never = () => new Promise<string>(() => {});
const slow = (ms: number, value = "late") =>
  () => new Promise<string>((r) => setTimeout(() => r(value), ms));

describe("callWithTimeout", () => {
  it("returns the value when the task answers in time", async () => {
    const r = await callWithTimeout(async () => "ok", 50);
    expect(r).toEqual({ ok: true, value: "ok" });
  });

  it("gives up on a task that never answers", async () => {
    const r = await callWithTimeout(never, 20);
    expect(r).toEqual({ ok: false, reason: "timeout" });
  });

  it("reports a thrown error rather than hanging on it", async () => {
    const boom = new Error("network down");
    const r = await callWithTimeout(async () => {
      throw boom;
    }, 50);
    expect(r).toEqual({ ok: false, reason: "threw", error: boom });
  });

  it("treats a resolved failure value as an answer, not a timeout", async () => {
    // The supabase-js shape: resolves with an error inside.
    const r = await callWithTimeout(async () => ({ error: "Invalid login credentials" }), 50);
    expect(r.ok).toBe(true);
  });

  it("leaves no pending timer once the task wins the race", async () => {
    // Asserted on observable timer state rather than by spying on the global
    // clearTimeout — an unrestored spy on a global breaks every later test in
    // the file, which is exactly what happened the first time this was written.
    vi.useFakeTimers();
    try {
      await callWithTimeout(async () => "fast", 10_000);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("retryOnNoAnswer", () => {
  it("does not retry a task that answers first time", async () => {
    const task = vi.fn(async () => "ok");
    const r = await retryOnNoAnswer(task, { timeoutMs: 50, attempts: 3 });
    expect(r).toEqual({ ok: true, value: "ok" });
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("retries a hung task and succeeds on the second attempt", async () => {
    // The real-world case: intermittent gateway failure, ~2 in 5 hanging.
    let call = 0;
    const task = vi.fn(() => {
      call += 1;
      return call === 1 ? never() : Promise.resolve("recovered");
    });
    const r = await retryOnNoAnswer(task, { timeoutMs: 20, attempts: 2 });
    expect(r).toEqual({ ok: true, value: "recovered" });
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("gives up after the allowed attempts and reports the failure", async () => {
    const task = vi.fn(never);
    const r = await retryOnNoAnswer(task, { timeoutMs: 15, attempts: 2 });
    expect(r).toEqual({ ok: false, reason: "timeout" });
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("never retries a resolved failure value", async () => {
    // Retrying a wrong password would only burn the auth rate limit.
    const task = vi.fn(async () => ({ error: "Invalid login credentials" }));
    await retryOnNoAnswer(task, { timeoutMs: 50, attempts: 3 });
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("always attempts at least once, even if asked for zero", async () => {
    const task = vi.fn(async () => "ok");
    const r = await retryOnNoAnswer(task, { timeoutMs: 50, attempts: 0 });
    expect(r.ok).toBe(true);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("succeeds when a slow-but-alive task fits inside the deadline", async () => {
    const r = await retryOnNoAnswer(slow(10), { timeoutMs: 200, attempts: 2 });
    expect(r).toEqual({ ok: true, value: "late" });
  });
});
