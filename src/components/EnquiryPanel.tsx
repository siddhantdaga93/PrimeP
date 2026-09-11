// Paste a customer enquiry, check what was understood, drop it into the quote.
//
// This half is the input: the textarea, the attachments, and the call to the
// parse endpoint. The review that follows lives in EnquiryReview.tsx, which is
// where the screen's real work happens — parsing is never trusted blindly, and
// a rep confirms every line before anything reaches a customer's quotation.
import { useMemo, useRef, useState } from "react";
import type { PriceRow, LineItem, LineUnit } from "../data/types";
import type { ParsedRequest } from "../lib/parseTypes";
import type { CompanyKey } from "../lib/companies";
import { parseEnquiry, fileToAttachment, type Attachment } from "../lib/parseClient";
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

/** Rough size from the base64 payload — attachments carry no separate size field. */
function attachmentSize(file: Attachment): string {
  const bytes = (file.data.length * 3) / 4;
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function attachmentIcon(file: Attachment): string {
  return file.kind === "pdf" ? "📄" : "🖼️";
}

const ACCEPTED_TYPES = "image/*,application/pdf";

export default function EnquiryPanel({ prices, onApply, onCancel }: Props) {
  const [phase, setPhase] = useState<Phase>("input");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [parsed, setParsed] = useState<ParsedRequest | null>(null);
  const [resolutions, setResolutions] = useState<Resolution[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);

  const missingFields = useMemo(() => {
    if (!parsed) return [];
    return REQUIRED_FIELDS.filter(({ key }) => {
      const value = (parsed.customer as Record<string, string | undefined>)[key];
      return !value || !value.trim();
    });
  }, [parsed]);

  async function addFiles(files: FileList | File[] | null) {
    if (!files) return;
    const next: Attachment[] = [];
    for (const file of Array.from(files)) {
      if (file.type === "application/pdf" || file.type.startsWith("image/")) {
        next.push(await fileToAttachment(file));
      } else {
        setError(`${file.name} isn't an image or PDF. Paste spreadsheet contents as text.`);
      }
    }
    if (next.length > 0) setError("");
    setAttachments((prev) => [...prev, ...next]);
  }

  function onDragEnter(e: React.DragEvent) {
    e.preventDefault();
    dragCounter.current += 1;
    if (e.dataTransfer.types.includes("Files")) setDragging(true);
  }
  function onDragOver(e: React.DragEvent) {
    e.preventDefault(); // required for onDrop to fire
  }
  function onDragLeave(e: React.DragEvent) {
    e.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setDragging(false);
    }
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    dragCounter.current = 0;
    setDragging(false);
    void addFiles(e.dataTransfer.files);
  }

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
        <p className="enquiry-intro">
          Paste an email, WhatsApp list or BOQ, or attach a photo or PDF. You'll
          check everything before it reaches the quote.
        </p>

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

        <div
          className={`dropzone${dragging ? " dragging" : ""}${busy ? " disabled" : ""}`}
          onDragEnter={busy ? undefined : onDragEnter}
          onDragOver={busy ? undefined : onDragOver}
          onDragLeave={busy ? undefined : onDragLeave}
          onDrop={busy ? undefined : onDrop}
          onClick={busy ? undefined : () => fileInputRef.current?.click()}
          role="button"
          tabIndex={busy ? -1 : 0}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            multiple
            disabled={busy}
            style={{ display: "none" }}
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="dropzone-icon">📎</div>
          <div className="dropzone-text">
            <strong>Drag and drop</strong> a photo or PDF here, or click to browse
          </div>
          <div className="dropzone-hint">JPG, PNG or PDF · up to 8MB each</div>
        </div>

        {attachments.length > 0 && (
          <div className="attachment-list">
            {attachments.map((file, i) => (
              <div className="attachment-chip" key={i}>
                <span className="attachment-icon">{attachmentIcon(file)}</span>
                <span className="attachment-name" title={file.name}>
                  {file.name}
                </span>
                <span className="attachment-size">{attachmentSize(file)}</span>
                <button
                  className="attachment-remove"
                  title="Remove"
                  onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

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
