// Client side of the parse endpoint.
//
// Builds the catalogue digest from whatever price data the app is currently running
// on — bundled seed, cached, or live Google Sheet — so the model is always describing
// the same catalogue the resolver will match against.
import type { PriceRow } from "../data/types";
import type { ParsedRequest } from "./parseTypes";
import { buildCatalogueDigest } from "./catalogueDigest";
import { authHeaders } from "./authHeaders";

export type Attachment = {
  kind: "image" | "pdf";
  mediaType: string;
  /** base64 without the data: prefix */
  data: string;
  /** Original filename, for display only. */
  name: string;
};

export type ParseUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
};

export type ParseOutcome =
  | { ok: true; request: ParsedRequest; usage: ParseUsage }
  | { ok: false; error: string; retryable: boolean };

const ENDPOINT = "/api/parse";

/** Read a File as base64 (no data: prefix) for sending to the model. */
export function fileToAttachment(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const result = String(reader.result);
      const base64 = result.slice(result.indexOf(",") + 1);
      resolve({
        kind: file.type === "application/pdf" ? "pdf" : "image",
        mediaType: file.type,
        data: base64,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  });
}

export async function parseEnquiry(
  input: string,
  prices: PriceRow[],
  attachments: Attachment[] = []
): Promise<ParseOutcome> {
  if (!input.trim() && attachments.length === 0) {
    return { ok: false, error: "Paste an enquiry or attach a file first.", retryable: false };
  }

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        digest: buildCatalogueDigest(prices),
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
      // 404 almost always means the app is running on `npm run dev`, where the
      // serverless function isn't served. Point at the fix rather than the symptom.
      if (response.status === 404) {
        message = "Parsing isn't available here. Run `vercel dev` instead of `npm run dev`.";
      }
      return {
        ok: false,
        error: message,
        retryable: response.status === 429 || response.status === 529,
      };
    }

    const body = (await response.json()) as { result: ParsedRequest; usage: ParseUsage };
    const request = body.result;
    if (!request || !Array.isArray(request.lines)) {
      return { ok: false, error: "The response wasn't in the expected shape.", retryable: true };
    }
    return { ok: true, request, usage: body.usage };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection.", retryable: true };
  }
}
