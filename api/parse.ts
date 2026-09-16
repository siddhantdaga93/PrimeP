// Vercel serverless function: customer enquiry in, structured picks out.
//
// This is the whole backend. It is stateless and does exactly one thing — hold the
// API key (which must never reach the browser) and relay one Claude call. It returns
// picks, never prices; resolve.ts on the client turns those into real catalogue rows.
//
// The catalogue digest is sent by the client rather than built here, so it always
// reflects whatever price data the app is actually running on — including a freshly
// updated Google Sheet — without redeploying this function.
import Anthropic from "@anthropic-ai/sdk";
import type { VercelRequest, VercelResponse } from "@vercel/node";
// Extension required: Vercel compiles this file straight to plain Node ESM
// rather than bundling, and this project's package.json has "type": "module",
// so Node's native ESM resolver needs the real .js filename — an extension-less
// specifier here crashed the deployed function with a module-not-found error
// invisible from the response (it read as a bare "FUNCTION_INVOCATION_FAILED").
import { SYSTEM_PROMPT, PARSE_TOOL, PROMPT_VERSION } from "./_prompt.js";

// Sonnet, not Haiku. Measured on a 10-line enquiry drawn from real RFQs, same
// prompt (v3) and digest: Haiku scored 24/26 fields on every run, Sonnet 26/26.
// Haiku ignored an explicit rule in three runs out of three (read "110MM PVC
// COLLAR 6KG" as PVC pipe), and silently picked a PPR pipe variant — Single
// Layer or Triple Layer, which price differently — where Sonnet correctly left
// it for the rep. Cost is ~₹1.7 per such enquiry against ~₹0.7; one wrong line
// on a quote costs more. PARSE_MODEL still overrides for comparisons.
const MODEL = process.env.PARSE_MODEL ?? "claude-sonnet-5";

// A 70-line RFQ produces a lot of JSON; leave generous headroom.
const MAX_TOKENS = 16000;

// Guard rails against a runaway or malicious payload.
const MAX_TEXT_CHARS = 200_000;
const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

type Attachment = {
  kind: "image" | "pdf";
  mediaType: string;
  /** base64, without the data: prefix */
  data: string;
};

type ParseBody = {
  digest?: string;
  input?: string;
  attachments?: Attachment[];
};

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

function bad(res: VercelResponse, status: number, message: string) {
  return res.status(status).json({ error: message });
}

/**
 * Make the model's tool output safe to hand to the client, or reject it.
 *
 * A tool schema is a strong constraint, not a guarantee: Haiku has been seen
 * returning `lines` as a JSON *string* rather than an array. The browser then
 * calls .map on a string, throws inside the parse screen, and the rep is left
 * looking at a dead page with no idea why. One parse attempt fixes the case
 * seen; anything still not an array is refused here, where the message can say
 * what happened and the rep can simply press the button again.
 */
export function repairResult(input: unknown): Record<string, unknown> | null {
  if (typeof input !== "object" || input === null) return null;
  const out = { ...(input as Record<string, unknown>) };

  for (const key of ["lines", "ignored"]) {
    const value = out[key];
    if (value === undefined || Array.isArray(value)) continue;
    if (typeof value === "string") {
      try {
        const parsed: unknown = JSON.parse(value);
        if (Array.isArray(parsed)) {
          out[key] = parsed;
          continue;
        }
      } catch {
        /* falls through to the rejection below */
      }
    }
    if (key === "lines") return null;
    delete out[key]; // a broken `ignored` costs nothing; drop it and carry on
  }

  if (!Array.isArray(out.lines)) return null;
  return out;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return bad(res, 405, "Use POST");

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return bad(
      res,
      500,
      "ANTHROPIC_API_KEY is not set on the server. Add it in Vercel → Settings → Environment Variables."
    );
  }

  // Optional shared passphrase. Unset means open; set means the app must send a
  // matching x-parse-key header. Lets access be tightened later without a code change.
  const sharedSecret = process.env.PARSE_SHARED_SECRET;
  if (sharedSecret && req.headers["x-parse-key"] !== sharedSecret) {
    return bad(res, 401, "Unauthorised");
  }

  const body = (req.body ?? {}) as ParseBody;
  const digest = typeof body.digest === "string" ? body.digest : "";
  const input = typeof body.input === "string" ? body.input.trim() : "";
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (!digest) return bad(res, 400, "Missing catalogue digest");
  if (!input && attachments.length === 0) return bad(res, 400, "Nothing to parse");
  if (input.length > MAX_TEXT_CHARS) return bad(res, 413, "Request text is too long");
  if (attachments.length > MAX_ATTACHMENTS) {
    return bad(res, 413, `At most ${MAX_ATTACHMENTS} attachments`);
  }

  const content: Anthropic.ContentBlockParam[] = [];

  for (const file of attachments) {
    if (!file || typeof file.data !== "string") return bad(res, 400, "Malformed attachment");
    // base64 inflates by ~4/3; check the decoded size.
    if ((file.data.length * 3) / 4 > MAX_ATTACHMENT_BYTES) {
      return bad(res, 413, "An attachment is too large (8MB limit)");
    }
    if (file.kind === "image") {
      if (!IMAGE_TYPES.includes(file.mediaType)) {
        return bad(res, 400, `Unsupported image type ${file.mediaType}`);
      }
      content.push({
        type: "image",
        source: { type: "base64", media_type: file.mediaType as never, data: file.data },
      });
    } else if (file.kind === "pdf") {
      content.push({
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: file.data },
      });
    } else {
      return bad(res, 400, "Attachment kind must be image or pdf");
    }
  }

  content.push({
    type: "text",
    text: input
      ? `Customer enquiry:\n\n${input}`
      : "The customer's enquiry is in the attached file(s).",
  });

  const client = new Anthropic({ apiKey });

  try {
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: [
        { type: "text", text: SYSTEM_PROMPT },
        {
          // The digest is stable between requests, so cache it rather than paying
          // for ~3.3k tokens on every enquiry.
          type: "text",
          text: `# CATALOGUE\n\n${digest}`,
          cache_control: { type: "ephemeral" },
        },
      ],
      tools: [PARSE_TOOL as Anthropic.Tool],
      tool_choice: { type: "tool", name: PARSE_TOOL.name },
      messages: [{ role: "user", content }],
    });

    const toolUse = message.content.find(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
    );
    if (!toolUse) {
      return bad(res, 502, "The model did not return a structured result. Try again.");
    }

    const result = repairResult(toolUse.input);
    if (!result) {
      return bad(res, 502, "The model returned a malformed result. Try again.");
    }

    return res.status(200).json({
      result,
      // Which prompt and model actually produced this. Reported on every
      // response rather than only in logs: comparing two prompt versions is
      // pointless if you can't tell which one you were looking at, and a
      // mistyped PARSE_PROMPT_VERSION silently falling back to the default is
      // exactly the kind of thing that wastes an afternoon otherwise.
      promptVersion: PROMPT_VERSION,
      model: MODEL,
      usage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      },
    });
  } catch (error) {
    const err = error as { status?: number; message?: string };
    // Surface rate limits and overloads distinctly so the UI can suggest a retry.
    if (err.status === 429) return bad(res, 429, "Rate limited — wait a moment and retry.");
    if (err.status === 529) return bad(res, 529, "The model is busy — retry shortly.");
    // eslint-disable-next-line no-console
    console.error("parse failed:", err.message ?? error);
    return bad(res, 502, err.message ?? "Parsing failed");
  }
}
