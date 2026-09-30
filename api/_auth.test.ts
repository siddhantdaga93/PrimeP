import { describe, it, expect, vi } from "vitest";
import type { VercelRequest } from "@vercel/node";
import { requireSignedIn } from "./_auth";

const req = (authorization?: string) => ({ headers: { authorization } }) as unknown as VercelRequest;
const reply = (status: number) => vi.fn(async () => ({ ok: status < 300, status }) as Response);

describe("requireSignedIn", () => {
  it("refuses a call with no token, without asking Supabase", async () => {
    const f = reply(200);
    expect(await requireSignedIn(req(), f)).toMatchObject({ ok: false, status: 401 });
    expect(f).not.toHaveBeenCalled();
  });

  it("refuses something that is not a Bearer token", async () => {
    const f = reply(200);
    expect(await requireSignedIn(req("Basic abc"), f)).toMatchObject({ ok: false, status: 401 });
    expect(f).not.toHaveBeenCalled();
  });

  it("lets a token Supabase accepts through, and sends it on unchanged", async () => {
    const f = reply(200);
    expect(await requireSignedIn(req("Bearer tok123"), f)).toEqual({ ok: true });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/auth\/v1\/user$/);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok123");
  });

  it("refuses a token Supabase rejects (expired or forged)", async () => {
    expect(await requireSignedIn(req("Bearer bad"), reply(401))).toMatchObject({ ok: false, status: 401 });
    expect(await requireSignedIn(req("Bearer bad"), reply(403))).toMatchObject({ ok: false, status: 401 });
  });

  it("fails closed when Supabase is down or errors", async () => {
    expect(await requireSignedIn(req("Bearer t"), reply(500))).toMatchObject({ ok: false, status: 503 });
    const down = vi.fn(async () => {
      throw new Error("network");
    });
    expect(await requireSignedIn(req("Bearer t"), down as unknown as typeof fetch)).toMatchObject({
      ok: false,
      status: 503,
    });
  });
});
