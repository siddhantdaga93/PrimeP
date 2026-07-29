// Paste a customer enquiry, check what was understood, drop it into the quote.
//
// The review step is the point of this screen. Parsing is never trusted blindly:
// every line lands in one of three buckets and the rep confirms before anything
// reaches a quotation that goes to a customer.
import { useMemo, useRef, useState } from "react";
import type { PriceRow, LineItem, LineUnit } from "../data/types";
import type { ParsedRequest } from "../lib/parseTypes";
import type { CompanyKey } from "../lib/companies";
import { parseEnquiry, fileToAttachment, type Attachment } from "../lib/parseClient";
import { resolveRequest, summarise, type Resolution } from "../lib/resolve";
import { sizeLabel } from "../lib/catalogueDigest";
import { categoryLabel } from "../data/categoryConfig";
import { money } from "../lib/format";
import type { Customer } from "../state/quoteReducer";

export type EnquiryOutcome = {
  customer: Partial<Customer>;
  company?: CompanyKey;
  /**
   * `description` is the customer's own wording. Our real quotes echo their phrasing
   * back — "PVC COLLER 63MM ,6 Kg Pressure" — so they can tick the quote off against
   * their enquiry line by line. It also sidesteps a catalogue description naming the
   * wrong product when one section holds several product families.
   */
  lines: { row: PriceRow; unit: LineUnit; qty: number; description: string }[];
  customLines: Partial<LineItem>[];
};

type Props = {
  prices: PriceRow[];
  onApply: (outcome: EnquiryOutcome) => void;
  onCancel: () => void;
};

type Phase = "input" | "parsing" | "review";

/**
 * What to do with a line we can't quote: leave it out, add it as a manual line, or
 * substitute one of the near matches. The substitution matters — a contradictory
 * size like '1" (32mm)' fails to match while the right product (1-1/4" = 32mm) is
 * sitting in the nearest list, and without this the rep would read "not available"
 * and drop a line we can actually supply.
 */
type MissingChoice = "skip" | "manual" | `use:${number}`;

const REQUIRED_FIELDS: { key: keyof Customer; label: string }[] = [
  { key: "name", label: "Customer name" },
  { key: "address", label: "Address" },
  { key: "pincode", label: "Pincode" },
];

function describe(row: PriceRow): string {
  const size = sizeLabel(row);
  const spec = row.spec ? ` ${row.spec}` : "";
  return `${row.productFamily}${size ? ` ${size}` : ""}${spec}`;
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
  // Per-line decisions, keyed by index into `resolutions`.
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [missing, setMissing] = useState<Record<number, MissingChoice>>({});
  const [showMatched, setShowMatched] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);

  const counts = useMemo(() => summarise(resolutions), [resolutions]);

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
    setParsed(outcome.request);
    setResolutions(resolved);
    // Default every unavailable line to "add manually" — a rep is far more likely
    // to want to quote an alternative than to silently drop a customer's request.
    const defaults: Record<number, MissingChoice> = {};
    resolved.forEach((r, i) => {
      if (r.status === "unavailable") defaults[i] = "manual";
    });
    setMissing(defaults);
    setShowMatched(resolved.filter((r) => r.status === "matched").length <= 8);
    setPhase("review");
  }

  function apply() {
    const lines: EnquiryOutcome["lines"] = [];
    const customLines: Partial<LineItem>[] = [];

    resolutions.forEach((resolution, index) => {
      const wording = resolution.line.raw.trim();

      if (resolution.status === "matched") {
        lines.push({
          row: resolution.row,
          unit: resolution.unit,
          qty: resolution.qty,
          description: wording,
        });
        return;
      }
      if (resolution.status === "ambiguous") {
        const chosen = picks[index];
        if (chosen === undefined) return; // left unanswered — skip rather than guess
        const row = resolution.candidates[chosen];
        lines.push({
          row,
          unit: row.unit as LineUnit,
          qty: resolution.line.qty || 1,
          description: wording,
        });
        return;
      }
      const choice = missing[index] ?? "manual";
      if (choice.startsWith("use:")) {
        const row = resolution.nearest[Number(choice.slice(4))];
        if (row) {
          // Substituting a different size, so state what we're actually supplying
          // alongside what they asked for — the same inline correction the reps
          // make by hand ("U PVC COLLAR 15MM 1/2\"" against a request for 16MM).
          lines.push({
            row,
            unit: row.unit as LineUnit,
            qty: resolution.line.qty || 1,
            description: `${wording} — supplying ${describe(row)}`,
          });
        }
        return;
      }
      if (choice === "manual") {
        customLines.push({
          description: resolution.line.raw,
          qty: resolution.line.qty || 1,
          unit: resolution.line.unit ?? "NOS",
          listPrice: 0,
        });
      }
    });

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
          Paste the customer's email, WhatsApp list or BOQ — or drop a photo or PDF of
          it below. Everything is checked before it reaches the quote.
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

  const matched = resolutions
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.status === "matched");
  const ambiguous = resolutions
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.status === "ambiguous");
  const unavailable = resolutions
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.status === "unavailable");
  const unanswered = ambiguous.filter(({ i }) => picks[i] === undefined).length;

  return (
    <div className="card enquiry-card">
      <h2>Check what was understood</h2>

      <div className="parse-summary">
        <span className="pill ok">{counts.matched} ready</span>
        {counts.ambiguous > 0 && <span className="pill warn">{counts.ambiguous} need a pick</span>}
        {counts.unavailable > 0 && (
          <span className="pill bad">{counts.unavailable} not available</span>
        )}
        {parsed?.customer.name && (
          <span style={{ marginLeft: "auto", color: "var(--muted)" }}>
            {parsed.customer.name}
            {parsed.customer.city ? `, ${parsed.customer.city}` : ""}
          </span>
        )}
      </div>

      {missingFields.length > 0 && (
        <div className="banner warn" style={{ marginTop: 12 }}>
          <strong>Still needed before this can be generated:</strong>{" "}
          {missingFields.map((f) => f.label).join(" · ")} — add it on the next screen.
        </div>
      )}

      {ambiguous.length > 0 && (
        <section className="parse-group">
          <h3>Needs a pick ({ambiguous.length})</h3>
          {ambiguous.map(({ r, i }) => {
            if (r.status !== "ambiguous") return null;
            return (
              <div key={i} className="parse-row">
                <div className="parse-raw">
                  “{r.line.raw}” <span className="qty-chip">× {r.line.qty}</span>
                </div>
                <select
                  value={picks[i] ?? ""}
                  onChange={(e) =>
                    setPicks((prev) => ({ ...prev, [i]: Number(e.target.value) }))
                  }
                >
                  <option value="">— choose one —</option>
                  {r.candidates.map((row, ci) => (
                    <option key={ci} value={ci}>
                      {categoryLabel(row.category)} · {describe(row)} · {money(row.listPricePerUnit)}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </section>
      )}

      {unavailable.length > 0 && (
        <section className="parse-group">
          <h3>We don't stock these ({unavailable.length})</h3>
          {unavailable.map(({ r, i }) => {
            if (r.status !== "unavailable") return null;
            return (
              <div key={i} className="parse-row">
                <div className="parse-raw">
                  “{r.line.raw}” <span className="qty-chip">× {r.line.qty}</span>
                  <div className="parse-reason">
                    {r.reason}
                    {r.nearest.length > 0 && (
                      <> — nearest: {r.nearest.map(describe).join(", ")}</>
                    )}
                  </div>
                </div>
                <select
                  value={missing[i] ?? "manual"}
                  onChange={(e) =>
                    setMissing((prev) => ({ ...prev, [i]: e.target.value as MissingChoice }))
                  }
                >
                  <option value="manual">Add as manual line</option>
                  <option value="skip">Leave out</option>
                  {r.nearest.length > 0 && (
                    <optgroup label="Quote one of these instead">
                      {r.nearest.map((row, ni) => (
                        <option key={ni} value={`use:${ni}`}>
                          {describe(row)} · {money(row.listPricePerUnit)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            );
          })}
        </section>
      )}

      {matched.length > 0 && (
        <section className="parse-group">
          <h3>
            Ready to quote ({matched.length}){" "}
            <button className="ghost" style={{ padding: "0 8px" }} onClick={() => setShowMatched((v) => !v)}>
              {showMatched ? "hide" : "show"}
            </button>
          </h3>
          {showMatched &&
            matched.map(({ r, i }) => {
              if (r.status !== "matched") return null;
              return (
                <div key={i} className="parse-row">
                  <div className="parse-raw">
                    {describe(r.row)} <span className="qty-chip">× {r.qty} {r.unit}</span>
                    <div className="parse-reason">
                      from “{r.line.raw}”
                      {r.notes.length > 0 && <> — {r.notes.join("; ")}</>}
                    </div>
                  </div>
                  <span style={{ whiteSpace: "nowrap" }}>{money(r.row.listPricePerUnit)}</span>
                </div>
              );
            })}
        </section>
      )}

      {parsed?.ignored && parsed.ignored.length > 0 && (
        <details className="parse-group">
          <summary>Skipped as not our supply ({parsed.ignored.length})</summary>
          <ul style={{ color: "var(--muted)", fontSize: 13 }}>
            {parsed.ignored.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="btn-row" style={{ marginTop: 16 }}>
        <button className="primary" onClick={apply}>
          Add to quote →
        </button>
        <button className="ghost" onClick={() => setPhase("input")}>
          ← Back to the enquiry
        </button>
        <button className="ghost" onClick={onCancel}>
          Cancel
        </button>
        {unanswered > 0 && (
          <span style={{ color: "var(--muted)", fontSize: 13 }}>
            {unanswered} unpicked item{unanswered === 1 ? "" : "s"} will be left out
          </span>
        )}
      </div>
    </div>
  );
}
