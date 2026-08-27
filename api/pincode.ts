// Vercel serverless function: Indian PIN code in, city/state out.
//
// A PIN code deterministically maps to one district and state — public India
// Post data, not something worth asking an LLM to infer from ambiguous,
// comma-separated address text. This proxies India Post's own free public
// API rather than calling it directly from the browser, for two reasons: it
// sidesteps any CORS uncertainty on a third-party government endpoint that
// wasn't built for arbitrary browser origins, and it keeps one consistent
// egress pattern alongside the existing api/parse.ts.
import type { VercelRequest, VercelResponse } from "@vercel/node";

const UPSTREAM = "https://api.postalpincode.in/pincode/";

type PostOffice = {
  District?: string;
  State?: string;
};
type UpstreamResult = {
  Status?: string;
  PostOffice?: PostOffice[] | null;
};

function bad(res: VercelResponse, status: number, message: string) {
  return res.status(status).json({ error: message });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return bad(res, 405, "Use GET");

  const raw = req.query.code;
  const code = typeof raw === "string" ? raw.trim() : "";

  // Reject anything that isn't a bare 6-digit PIN before it ever reaches
  // upstream — both a basic input check and a guard against this endpoint
  // being used as an open relay for arbitrary requests.
  if (!/^\d{6}$/.test(code)) {
    return bad(res, 400, "code must be exactly 6 digits");
  }

  try {
    const upstreamRes = await fetch(`${UPSTREAM}${code}`);
    if (!upstreamRes.ok) {
      return bad(res, 502, "Pincode lookup failed");
    }

    const data = (await upstreamRes.json()) as UpstreamResult[] | undefined;
    const first = data?.[0];
    const office = first?.Status === "Success" ? first.PostOffice?.[0] : undefined;

    if (!office?.District || !office.State) {
      return bad(res, 404, "Pincode not found");
    }

    return res.status(200).json({ city: office.District, state: office.State });
  } catch (error) {
    const err = error as { message?: string };
    // eslint-disable-next-line no-console
    console.error("pincode lookup failed:", err.message ?? error);
    return bad(res, 502, "Pincode lookup failed");
  }
}
