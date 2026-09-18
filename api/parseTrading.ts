// Vercel serverless function: a trading/supplier price list in, priced lines
// out.
//
// Deliberately a separate endpoint from api/parse.ts, not a mode flag on it —
// that function's whole contract is "never returns a price; resolve.ts is the
// only thing that turns a pick into money" (see its own header comment). This
// one inverts that on purpose: the price IS the input, read straight off the
// document, about to become the rep's cost basis before markup. Mixing the
// two contracts into one endpoint risked one silently leaking into the other.
//
// Everything else — attachment handling, size limits, the malformed-tool-
// output safety net — is copied from parse.ts rather than imported, so this
// stays free-standing and a change to the enquiry endpoint can never quietly
// alter this one.
import Anthropic from "@anthropic-ai/sdk";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { SYSTEM_PROMPT, PARSE_TOOL } from "./_prompts/trading.js";
import { repairResult } from "./parse.js";

const MODEL = process.env.PARSE_MODEL ?? "claude-sonnet-5";
const MAX_TOKENS = 16000;

const MAX_TEXT_CHARS = 200_000;
const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

type Attachment = {
  kind: "image" | "pdf";
  mediaType: string;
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
      ? `Price list:\n\n${input}`
      : "The price list is in the attached file(s).",
  });

  const client = new Anthropic({ apiKey });

  try {
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: [
        { type: "text", text: SYSTEM_PROMPT },
        {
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
      model: MODEL,
      usage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      },
    });
  } catch (error) {
    const err = error as { status?: number; message?: string };
    if (err.status === 429) return bad(res, 429, "Rate limited — wait a moment and retry.");
    if (err.status === 529) return bad(res, 529, "The model is busy — retry shortly.");
    // eslint-disable-next-line no-console
    console.error("parseTrading failed:", err.message ?? error);
    return bad(res, 502, err.message ?? "Parsing failed");
  }
}
