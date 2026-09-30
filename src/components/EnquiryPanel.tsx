// Paste a customer enquiry, check what was understood, drop it into the quote.
//
// This half is the input: the textarea, the attachments, and the call to the
// parse endpoint. The review that follows lives in EnquiryReview.tsx, which is
// where the screen's real work happens — parsing is never trusted blindly, and
// a rep confirms every line before anything reaches a customer's quotation.
import { useMemo, useState } from "react";
import type { PriceRow, LineItem, LineUnit } from "../data/types";
import type { ParsedRequest } from "../lib/parseTypes";
import type { CompanyKey } from "../lib/companies";
import { parseEnquiry } from "../lib/parseClient";
import { useAttachments } from "../lib/useAttachments";
import AttachmentDropzone from "./AttachmentDropzone";
import { resolveRequest, type Resolution } from "../lib/resolve";
import { buildReviewRows, plannedLine, rowOutcome } from "../lib/enquiryReview";
import EnquiryReview, { type Approvals, type Decisions } from "./EnquiryReview";
import { lookupPincode, isValidPincode, extractPincode } from "../lib/pincode";
import type { Customer } from "../state/quoteReducer";

export type EnquiryOutcome = {
  customer: Partial<Customer>;
  company?: CompanyKey;
  /**
   * No `description` here on purpose: `ADD_LINE` falls back to the catalogue's
   * own standard wording (`defaultDescription`) whenever none is given, and
   * that fallback is exactly what should print — a quote reads the same way
   * regardless of whether the line came from the catalogue picker or an
   * enquiry, never the customer's own spelling and phrasing echoed back.
   */
  lines: { row: PriceRow; unit: LineUnit; qty: number }[];
  customLines: Partial<LineItem>[];
};

type Props = {
  prices: PriceRow[];
  onApply: (outcome: EnquiryOutcome) => void;
  onCancel: () => void;
};

type Phase = "input" | "parsing" | "review";

const REQUIRED_FIELDS: { key: keyof Customer; label: string }[] = [
  { key: "name", label: "Customer name" },
  { key: "address", label: "Address" },
  { key: "pincode", label: "Pincode" },
];

/**
 * Override the model's city/state with a deterministic lookup whenever a
 * pincode is available — either the one it returned, or one sitting inside
 * the address text it left whole. An official district/state beats an LLM's
 * guess at where "address" ends and "city" begins; see pincode.ts for why
 * this is a lookup rather than something worth re-prompting the model for.
 *
 * Always overwrites when a pincode resolves — a real lookup is more reliable
 * than the model's guess even when it did offer one, and it stops repeat
 * customers from accumulating spelling variants ("Blore" / "Bengaluru") across
 * quotes. Leaves city/state untouched when no pincode can be found at all —
 * no regression from before this existed.
 */
async function withLookedUpCityState(request: ParsedRequest): Promise<ParsedRequest> {
  const { customer } = request;
  const typed = customer.pincode?.trim();
  const candidate =
    typed && isValidPincode(typed) ? typed : extractPincode(customer.address ?? "");
  if (!candidate) return request;

  const resolved = await lookupPincode(candidate);
  if (!resolved) return request;

  return {
    ...request,
    customer: { ...customer, ...resolved, pincode: candidate },
  };
}

export default function EnquiryPanel({ prices, onApply, onCancel }: Props) {
  const [phase, setPhase] = useState<Phase>("input");
  const [input, setInput] = useState("");
  const attachmentState = useAttachments();
  const { attachments, error, setError } = attachmentState;
  const [parsed, setParsed] = useState<ParsedRequest | null>(null);
  const [resolutions, setResolutions] = useState<Resolution[]>([]);

  const missingFields = useMemo(() => {
    if (!parsed) return [];
    return REQUIRED_FIELDS.filter(({ key }) => {
      const value = (parsed.customer as Record<string, string | undefined>)[key];
      return !value || !value.trim();
    });
  }, [parsed]);

  async function runParse() {
    setPhase("parsing");
    setError("");
    const outcome = await parseEnquiry(input, prices, attachments);
    if (!outcome.ok) {
      setError(outcome.error);
      setPhase("input");
      return;
    }
    const resolved = resolveRequest(outcome.request, prices);
    setParsed(await withLookedUpCityState(outcome.request));
    setResolutions(resolved);
    setPhase("review");
  }

  /**
   * Turn the rep's decisions into quote lines.
   *
   * Reads the same `rowOutcome`/`plannedLine` the review table used to compute
   * status and amounts, so what the screen promised and what lands in the
   * quote cannot drift apart — a clean match that was never ticked "confirmed"
   * is excluded here for exactly the reason it showed as unresolved there.
   */
  function apply(decisions: Decisions, approvals: Approvals) {
    const lines: EnquiryOutcome["lines"] = [];
    const customLines: Partial<LineItem>[] = [];

    for (const row of buildReviewRows(resolutions, parsed?.ignored ?? [])) {
      const decision = decisions[row.key] ?? "";
      const outcome = rowOutcome(row.resolution, decision, !!approvals[row.key]);

      if (outcome === "ready") {
        const planned = plannedLine(row.resolution, decision);
        if (planned) {
          lines.push({ row: planned.row, unit: planned.unit, qty: planned.qty });
        }
        continue;
      }

      if (outcome === "byhand") {
        // No catalogue row exists to standardise to, so this is the one place
        // the customer's own wording still reaches the quote — it's the only
        // description a rep pricing this by hand has to go on.
        customLines.push({
          description: row.raw,
          qty: row.qty > 0 ? row.qty : 1,
          unit: row.resolution?.line.unit ?? "NOS",
          listPrice: 0,
        });
      }
      // "pick" (undecided) and "confirm" (matched but not yet ticked) and
      // "out" contribute nothing — the review screen said so beside the
      // button before it was pressed.
    }

    onApply({
      customer: (parsed?.customer ?? {}) as Partial<Customer>,
      company: parsed?.company,
      lines,
      customLines,
    });
  }

  // --- input phase -------------------------------------------------------

  if (phase !== "review") {
    const busy = phase === "parsing";
    return (
      <div className="card enquiry-card">
        <h2>New quote from an enquiry</h2>
        <ul className="enquiry-points">
          <li>Paste an email, WhatsApp list or BOQ — or attach a photo or PDF.</li>
          <li>The items are read and matched to our catalogue.</li>
          <li>You check everything before it reaches the quote.</li>
        </ul>

        <label className="field">
          <span className="cap">Customer enquiry</span>
          <textarea
            className="enquiry-input"
            rows={12}
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              "Please send best quote for below materials.\nDelivery: SNC, Mudagal, Raichur-Dist.\n\nPVC FTA 20MM            NOS   45\nPVC COLLER 63MM, 6 KG   NOS   75\nMDPE PIPE-20MM          MTR   140"
            }
          />
        </label>

        <AttachmentDropzone state={attachmentState} busy={busy} />

        {error && (
          <div className="banner error" style={{ marginTop: 12 }}>
            {error}
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
          <button className="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            className="primary"
            onClick={() => void runParse()}
            disabled={busy || (!input.trim() && attachments.length === 0)}
          >
            {busy ? "Reading the enquiry…" : "Read enquiry →"}
          </button>
        </div>
      </div>
    );
  }

  // --- review phase ------------------------------------------------------

  // `phase` only becomes "review" after runParse() has set `parsed`, but the
  // compiler can't know that — and a bare `!` would turn a future reordering
  // into a white screen instead of a type error.
  if (!parsed) return null;

  return (
    <EnquiryReview
      parsed={parsed}
      resolutions={resolutions}
      missingFields={missingFields}
      onConfirm={apply}
      onBack={() => setPhase("input")}
      onCancel={onCancel}
    />
  );
}
