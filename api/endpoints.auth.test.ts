// The two endpoints that call Anthropic must refuse a caller with no valid
// sign-in BEFORE doing anything that costs money.
import { describe, it, expect, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import parse from "./parse";
import parseTrading from "./parseTrading";

function call(handler: (q: VercelRequest, r: VercelResponse) => unknown, headers: Record<string, string> = {}) {
  const out: { status?: number; body?: unknown } = {};
  const res = {
    status(n: number) {
      out.status = n;
      return this;
    },
    json(b: unknown) {
      out.body = b;
      return this;
    },
  } as unknown as VercelResponse;
  const req = { method: "POST", headers, body: { digest: "d", input: "110mm pipe" } } as unknown as VercelRequest;
  return Promise.resolve(handler(req, res)).then(() => out);
}

describe.each([
  ["parse", parse],
  ["parseTrading", parseTrading],
])("/api/%s", (_name, handler) => {
  it("answers 401 with no login, without ever contacting Anthropic", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const out = await call(handler);
    expect(out.status).toBe(401);
    expect(f).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("answers 401 when Supabase says the token is not real", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401 }) as Response));
    const out = await call(handler, { authorization: "Bearer forged" });
    expect(out.status).toBe(401);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
