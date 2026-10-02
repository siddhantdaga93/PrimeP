// Which enquiry-parsing prompt is live, and where the versions live.
//
// Kept in its own file (underscore-prefixed so Vercel doesn't route it) because
// this prompt is the product: nearly every accuracy problem is fixed here
// rather than in code. Each rule in a version file exists because a real
// request broke without it — the source RFQs are the SNC email, the WhatsApp
// material list, and the Infosys BOQ.
//
// Versions are frozen files under _prompts/, never edited in place once they
// have run against real traffic. Refining the prompt means adding v3 next to
// v2, not rewriting v2 — otherwise "it got worse last week" is unanswerable,
// because the thing that changed no longer exists to compare against.
//
// PARSE_PROMPT_VERSION selects at runtime (Vercel -> Settings -> Environment
// Variables), so a bad version is a one-setting rollback rather than a deploy,
// and two versions can be compared on the same real enquiry within minutes.
// Each version owns its tool schema as well as its text: the field descriptions
// are part of the prompt the model reads, so sharing them across versions would
// silently contaminate the comparison.
import * as v1 from "./_prompts/v1.js";
import * as v2 from "./_prompts/v2.js";
import * as v3 from "./_prompts/v3.js";
import * as v4 from "./_prompts/v4.js";
import * as v5 from "./_prompts/v5.js";
import * as v6 from "./_prompts/v6.js";

type PromptVersion = { SYSTEM_PROMPT: string; PARSE_TOOL: typeof v2.PARSE_TOOL };

const VERSIONS: Record<string, PromptVersion> = { v1, v2, v3, v4, v5, v6 };

/** The version used when PARSE_PROMPT_VERSION is unset or unrecognised. */
export const DEFAULT_PROMPT_VERSION = "v6";

const requested = (process.env.PARSE_PROMPT_VERSION ?? "").trim();
// An unrecognised value falls back rather than throwing: a typo in a dashboard
// env var should not take enquiry parsing down, and the resolved name is
// reported on every response so the mistake is visible rather than silent.
export const PROMPT_VERSION = requested in VERSIONS ? requested : DEFAULT_PROMPT_VERSION;

const active = VERSIONS[PROMPT_VERSION];

export const SYSTEM_PROMPT = active.SYSTEM_PROMPT;
export const PARSE_TOOL = active.PARSE_TOOL;
