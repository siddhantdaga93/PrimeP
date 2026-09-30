// Client side of the trading-list parse endpoint (api/parseTrading.ts).
//
// Deliberately its own small file rather than a mode on parseClient.ts — see
// api/parseTrading.ts's header for why the two endpoints are kept separate;
// keeping the client calls separate too means neither can quietly grow a
// dependency on the other's shape.
import type { TradingLine } from "./parseTypes";
import { authHeaders } from "./authHeaders";
import { fileToAttachment, type Attachment, type ParseUsage } from "./parseClient";

export type { Attachment };
export { fileToAttachment };

export type TradingParseOutcome =
  | { ok: true; lines: TradingLine[]; ignored: string[]; usage: ParseUsage }
  | { ok: false; error: string; retryable: boolean };

const ENDPOINT = "/api/parseTrading";

/**
 * No catalogue digest is sent, unlike parseEnquiry — this endpoint transcribes
 * a document rather than matching it against our range, so the ~3,900 tokens
 * of catalogue would be paid for on every request and used for nothing.
 */
export async function parseTradingList(
  input: string,
  attachments: Attachment[] = []
): Promise<TradingParseOutcome> {
  if (!input.trim() && attachments.length === 0) {
    return { ok: false, error: "Paste a price list or attach a file first.", retryable: false };
  }

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        input,
        attachments: attachments.map(({ kind, mediaType, data }) => ({
          kind,
          mediaType,
          data,
        })),
      }),
    });

    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        /* non-JSON error body — keep the status message */
      }
      if (response.status === 404) {
        message = "Parsing isn't available here. Run `vercel dev` instead of `npm run dev`.";
      }
      return {
        ok: false,
        error: message,
        retryable: response.status === 429 || response.status === 529,
      };
    }

    const body = (await response.json()) as {
      result: { lines: TradingLine[]; ignored?: string[] };
      usage: ParseUsage;
    };
    const result = body.result;
    if (!result || !Array.isArray(result.lines)) {
      return { ok: false, error: "The response wasn't in the expected shape.", retryable: true };
    }
    return { ok: true, lines: result.lines, ignored: result.ignored ?? [], usage: body.usage };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection.", retryable: true };
  }
}
