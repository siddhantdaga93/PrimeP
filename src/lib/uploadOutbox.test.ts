import { describe, it, expect, vi } from "vitest";
import { uploadOutbox, type UploadDeps } from "./uploadOutbox";
import type { OutboxItem } from "./outbox";
import { QuoteConflictError, QuoteNumberTakenError } from "./quotePayload";
import { ServerError, TimeoutError } from "./connectivity";
import type { PersistedQuote } from "../state/quoteReducer";

const item = (ref: string, madeAt: string, number = `PPF /D1-${ref}/2026-27`): OutboxItem => ({
  clientRef: ref,
  kind: "new",
  quoteId: null,
  expectedUpdatedAt: null,
  quote: { quoteNumber: number, lines: [], customer: { date: "29.09.2026" } } as unknown as PersistedQuote,
  createdBy: "MUKESH",
  madeAt,
  deviceCode: "D1",
  attention: null,
});

function deps(save: UploadDeps["save"], taken: string[] = []) {
  return {
    save: vi.fn(save),
    numbersStartingWith: vi.fn(async () => taken),
    remove: vi.fn(),
    mark: vi.fn(),
    replace: vi.fn((i: OutboxItem) => i),
    onUploaded: vi.fn(),
  };
}

const ok = async (i: OutboxItem) => ({ id: `id-${i.clientRef}`, updatedAt: "t" });

describe("uploadOutbox", () => {
  it("uploads everything oldest first and removes each only after it's confirmed", async () => {
    const d = deps(ok);
    const order: string[] = [];
    d.remove.mockImplementation((i: OutboxItem) => order.push(`remove ${i.clientRef}`));
    d.save.mockImplementation(async (i: OutboxItem) => {
      order.push(`save ${i.clientRef}`);
      return ok(i);
    });
    const r = await uploadOutbox([item("b", "2026-09-29T10:05:00Z"), item("a", "2026-09-29T10:00:00Z")], d);
    expect(order).toEqual(["save a", "remove a", "save b", "remove b"]);
    expect(r).toEqual({ uploaded: 2, stoppedUnreachable: false, stoppedSignIn: false, attention: 0 });
    expect(d.onUploaded).toHaveBeenCalledWith(expect.objectContaining({ clientRef: "a" }), { id: "id-a", updatedAt: "t" });
  });

  it("stops at the first 'server unreachable' and keeps the rest", async () => {
    const d = deps(async (i) => {
      if (i.clientRef === "b") throw new TypeError("Failed to fetch");
      return ok(i);
    });
    const r = await uploadOutbox(
      [item("a", "2026-09-29T10:00:00Z"), item("b", "2026-09-29T10:01:00Z"), item("c", "2026-09-29T10:02:00Z")],
      d
    );
    expect(r).toEqual({ uploaded: 1, stoppedUnreachable: true, stoppedSignIn: false, attention: 0 });
    expect(d.remove).toHaveBeenCalledTimes(1);
    expect(d.save).toHaveBeenCalledTimes(2);
  });

  it("treats a timed-out save as unreachable (the database may or may not have it — the retry is safe)", async () => {
    const d = deps(async () => {
      throw new TimeoutError();
    });
    const r = await uploadOutbox([item("a", "2026-09-29T10:00:00Z")], d);
    expect(r.stoppedUnreachable).toBe(true);
    expect(d.remove).not.toHaveBeenCalled();
    expect(d.mark).not.toHaveBeenCalled();
  });

  it("flags an edit someone else changed meanwhile, and carries on with the others", async () => {
    const d = deps(async (i) => {
      if (i.clientRef === "a") throw new QuoteConflictError("2026-09-29T11:00:00Z", "VIKAS");
      return ok(i);
    });
    const r = await uploadOutbox([item("a", "2026-09-29T10:00:00Z"), item("b", "2026-09-29T10:01:00Z")], d);
    expect(d.mark).toHaveBeenCalledWith("a", { reason: "conflict", by: "VIKAS", at: "2026-09-29T11:00:00Z" });
    expect(d.remove).toHaveBeenCalledWith(expect.objectContaining({ clientRef: "b" }));
    expect(d.remove).not.toHaveBeenCalledWith(expect.objectContaining({ clientRef: "a" }));
    expect(r).toEqual({ uploaded: 1, stoppedUnreachable: false, stoppedSignIn: false, attention: 1 });
  });

  it("never renumbers a printed number that turns out to be taken — it's flagged instead", async () => {
    const d = deps(async (i) => {
      throw new QuoteNumberTakenError(i.quote.quoteNumber);
    });
    await uploadOutbox([item("a", "2026-09-29T10:00:00Z")], d);
    expect(d.mark).toHaveBeenCalledWith("a", { reason: "number-taken" });
    expect(d.replace).not.toHaveBeenCalled();
    expect(d.save).toHaveBeenCalledTimes(1);
  });

  it("moves a revision to the next free REVISED n, since the printout only ever says REVISED", async () => {
    const d = deps(async (i) => {
      if (i.quote.quoteNumber === "PPF /64/2026-27 REVISED") throw new QuoteNumberTakenError(i.quote.quoteNumber);
      return ok(i);
    }, ["PPF /64/2026-27", "PPF /64/2026-27 REVISED"]);
    const r = await uploadOutbox([item("a", "2026-09-29T10:00:00Z", "PPF /64/2026-27 REVISED")], d);
    expect(d.numbersStartingWith).toHaveBeenCalledWith("PPF /64/2026-27");
    expect(d.replace).toHaveBeenCalledWith(
      expect.objectContaining({ quote: expect.objectContaining({ quoteNumber: "PPF /64/2026-27 REVISED 2" }) })
    );
    expect(r.uploaded).toBe(1);
  });

  it("flags a revision that's still taken after one renumber", async () => {
    const d = deps(async (i) => {
      throw new QuoteNumberTakenError(i.quote.quoteNumber);
    });
    await uploadOutbox([item("a", "2026-09-29T10:00:00Z", "PPF /64/2026-27 REVISED")], d);
    expect(d.save).toHaveBeenCalledTimes(2);
    expect(d.mark).toHaveBeenCalledWith("a", { reason: "number-taken" });
  });

  it("flags any other refusal with its message and carries on", async () => {
    const d = deps(async (i) => {
      if (i.clientRef === "a") throw new ServerError("violates check constraint", 400, "23514");
      return ok(i);
    });
    const r = await uploadOutbox([item("a", "2026-09-29T10:00:00Z"), item("b", "2026-09-29T10:01:00Z")], d);
    expect(d.mark).toHaveBeenCalledWith("a", { reason: "failed", message: "violates check constraint" });
    expect(r.uploaded).toBe(1);
  });

  it("stops, without flagging anything, when the session has expired", async () => {
    const d = deps(async () => {
      throw new ServerError("JWT expired", 401, "PGRST301");
    });
    const r = await uploadOutbox([item("a", "2026-09-29T10:00:00Z"), item("b", "2026-09-29T10:01:00Z")], d);
    expect(r.stoppedSignIn).toBe(true);
    expect(d.mark).not.toHaveBeenCalled();
    expect(d.save).toHaveBeenCalledTimes(1);
  });

  it("leaves alone anything already waiting for a person", async () => {
    const d = deps(ok);
    await uploadOutbox([{ ...item("a", "2026-09-29T10:00:00Z"), attention: { reason: "number-taken" } }], d);
    expect(d.save).not.toHaveBeenCalled();
  });
});
