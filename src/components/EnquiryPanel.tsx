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
import { netBasic } from "../lib/pricing";
import { lookupPincode, isValidPincode, extractPincode } from "../lib/pincode";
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
  // Same exclusion as defaultDescription() in quoteReducer.ts, and for the
  // same reason: keeps this preview honest about what will actually print.
  const standard = row.standard && row.category !== "PPH" ? ` ${row.standard}` : "";
  return `${row.productFamily}${size ? ` ${size}` : ""}${spec}${standard}`;
}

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

/**
 * List-price amount for a matched line — qty × the pre-discount unit price,
 * respecting the category's LENGTH pricing basis (e.g. one "length" = 6m).
 * Shown only as an at-a-glance subtotal on this screen; the real per-line
 * discount is applied once the line actually reaches the quote editor.
 */
function matchedAmount(r: Extract<Resolution, { status: "matched" }>): number {
  return netBasic(r.row.listPricePerUnit, r.unit, 0, r.row.priceUnitBasis, r.row.category) * r.qty;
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
  // Which "needs a pick" lines have expanded past their first 4 candidates.
  const [expandedCandidates, setExpandedCandidates] = useState<Record<number, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);

  const counts = useMemo(() => summarise(resolutions), [resolutions]);

  const matchedSubtotal = useMemo(
    () =>
      resolutions.reduce(
        (sum, r) => (r.status === "matched" ? sum + matchedAmount(r) : sum),
        0
      ),
    [resolutions]
  );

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
    // Default every unavailable line to "add manually" — a rep is far more likely
    // to want to quote an alternative than to silently drop a customer's request.
    const defaults: Record<number, MissingChoice> = {};
    resolved.forEach((r, i) => {
      if (r.status === "unavailable") defaults[i] = "manual";
    });
    setMissing(defaults);
    setExpandedCandidates({});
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

      <SummaryStrip
        counts={counts}
        ignoredCount={parsed?.ignored?.length ?? 0}
        customerName={parsed?.customer.name}
        customerCity={parsed?.customer.city}
      />

      {missingFields.length > 0 && (
        <div className="banner warn missing-fields-banner">
          <span>Still needed before this can be generated:</span>
          <div className="missing-fields-chips">
            {missingFields.map((f) => (
              <span key={f.key} className="pill bad">
                {f.label}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="parse-sections">
        {ambiguous.length > 0 && (
          <ResultSection
            tone="warn"
            icon="⚠️"
            title="Needs a pick"
            count={ambiguous.length}
            help="These matched more than one product in our catalogue — pick which one your customer means."
          >
            {ambiguous.map(({ r, i }) => {
              if (r.status !== "ambiguous") return null;
              const expanded = expandedCandidates[i] ?? false;
              const visible = expanded ? r.candidates : r.candidates.slice(0, 4);
              const extra = r.candidates.length - visible.length;
              const chosen = picks[i];
              return (
                <div
                  key={i}
                  className={`parse-item${chosen === undefined ? " needs-attention" : ""}`}
                >
                  <div className="parse-raw">
                    “{r.line.raw}” <span className="qty-chip">× {r.line.qty}</span>
                  </div>
                  <div className="option-list">
                    {visible.map((row, ci) => (
                      <OptionRow
                        key={ci}
                        row={row}
                        selected={chosen === ci}
                        onSelect={() => setPicks((prev) => ({ ...prev, [i]: ci }))}
                      />
                    ))}
                  </div>
                  {extra > 0 && (
                    <button
                      className="link-btn"
                      onClick={() =>
                        setExpandedCandidates((prev) => ({ ...prev, [i]: true }))
                      }
                    >
                      +{extra} more option{extra === 1 ? "" : "s"}
                    </button>
                  )}
                </div>
              );
            })}
          </ResultSection>
        )}

        {unavailable.length > 0 && (
          <ResultSection
            tone="bad"
            icon="🚫"
            title="We don't stock these"
            count={unavailable.length}
            help="Choose what to do with each — price it by hand, leave it out, or supply a close match instead."
          >
            {unavailable.map(({ r, i }) => {
              if (r.status !== "unavailable") return null;
              const choice = missing[i] ?? "manual";
              return (
                <div key={i} className="parse-item">
                  <div className="parse-raw">
                    “{r.line.raw}” <span className="qty-chip">× {r.line.qty}</span>
                  </div>
                  <div className="parse-reason">{r.reason}</div>
                  <div className="choice-toggle">
                    <button
                      type="button"
                      className={`choice-btn${choice === "manual" ? " active" : ""}`}
                      onClick={() => setMissing((prev) => ({ ...prev, [i]: "manual" }))}
                    >
                      Add as manual line
                    </button>
                    <button
                      type="button"
                      className={`choice-btn${choice === "skip" ? " active" : ""}`}
                      onClick={() => setMissing((prev) => ({ ...prev, [i]: "skip" }))}
                    >
                      Leave out
                    </button>
                  </div>
                  {r.nearest.length > 0 && (
                    <div className="substitute-block">
                      <div className="substitute-label">Or supply this instead</div>
                      <div className="option-list">
                        {r.nearest.map((row, ni) => (
                          <OptionRow
                            key={ni}
                            row={row}
                            selected={choice === `use:${ni}`}
                            onSelect={() =>
                              setMissing((prev) => ({ ...prev, [i]: `use:${ni}` }))
                            }
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </ResultSection>
        )}

        {matched.length > 0 && (
          <ResultSection
            tone="ok"
            icon="✅"
            title="Ready to quote"
            count={matched.length}
            help="Matched cleanly against the catalogue — nothing to decide here."
            collapsible
            collapsed={!showMatched}
            onToggle={() => setShowMatched((v) => !v)}
          >
            <table className="matched-table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="num">Qty</th>
                  <th className="num">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                {matched.map(({ r, i }) => {
                  if (r.status !== "matched") return null;
                  return (
                    <tr key={i}>
                      <td>
                        <div className="matched-desc">{describe(r.row)}</div>
                        <div className="parse-reason">
                          from “{r.line.raw}”
                          {r.notes.length > 0 && <> — {r.notes.join("; ")}</>}
                        </div>
                      </td>
                      <td className="num">
                        {r.qty} {r.unit}
                      </td>
                      <td className="num">{money(matchedAmount(r))}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2} className="matched-subtotal-label">
                    Subtotal (list price, before discount)
                  </td>
                  <td className="num matched-subtotal-value">{money(matchedSubtotal)}</td>
                </tr>
              </tfoot>
            </table>
          </ResultSection>
        )}

        {parsed?.ignored && parsed.ignored.length > 0 && (
          <details className="result-section tone-muted parse-ignored">
            <summary>
              <span className="result-section-icon">➖</span>
              Skipped as not our supply
              <span className="pill count-pill">{parsed.ignored.length}</span>
            </summary>
            <ul className="ignored-list">
              {parsed.ignored.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="parse-actions">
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
          <span className="unanswered-note">
            ⚠ {unanswered} unpicked item{unanswered === 1 ? "" : "s"} will be left out
          </span>
        )}
      </div>
    </div>
  );
}

// --- review-phase presentational pieces -----------------------------------

/**
 * Who the quote is for, and what became of every row in the enquiry.
 *
 * The total deliberately counts the ignored rows too, so it reconciles against
 * what the rep pasted: if they sent 12 lines and the breakdown only accounts
 * for 9, the natural question is what happened to the other 3 — and the answer
 * ("skipped as not our supply") should be on screen rather than inferred.
 */
function SummaryStrip({
  counts,
  ignoredCount,
  customerName,
  customerCity,
}: {
  counts: ReturnType<typeof summarise>;
  ignoredCount: number;
  customerName?: string;
  customerCity?: string;
}) {
  const total = counts.total + ignoredCount;
  return (
    <div className="parse-summary">
      <div className="parse-summary-customer">
        <span className="parse-summary-icon">👤</span>
        {customerName ? (
          <span>
            <strong>{customerName}</strong>
            {customerCity ? `, ${customerCity}` : ""}
          </span>
        ) : (
          <span className="parse-summary-nocustomer">
            No customer name detected — you'll need to add one
          </span>
        )}
      </div>

      <div className="parse-breakdown">
        <div className="parse-breakdown-total">
          {total} row{total === 1 ? "" : "s"} read from this enquiry
        </div>
        <ul className="parse-breakdown-list">
          {/* Always shown, even at zero: "nothing matched" is exactly the case a
              rep most needs to notice, and an absent line reads as an oversight. */}
          <li className="ok">
            <span className="n">{counts.matched}</span> ready to quote
          </li>
          {counts.ambiguous > 0 && (
            <li className="warn">
              <span className="n">{counts.ambiguous}</span> need
              {counts.ambiguous === 1 ? "s" : ""} a pick
            </li>
          )}
          {counts.unavailable > 0 && (
            <li className="bad">
              <span className="n">{counts.unavailable}</span> not available
            </li>
          )}
          {ignoredCount > 0 && (
            <li className="muted">
              <span className="n">{ignoredCount}</span> skipped as not our supply
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

type SectionTone = "ok" | "warn" | "bad";

/**
 * The one shape shared by every bucket below: a coloured accent, an icon +
 * title + count, and a plain-English line explaining what the bucket means —
 * so nobody has to infer what "ambiguous" or "unavailable" is supposed to mean.
 */
function ResultSection({
  tone,
  icon,
  title,
  count,
  help,
  collapsible = false,
  collapsed = false,
  onToggle,
  children,
}: {
  tone: SectionTone;
  icon: string;
  title: string;
  count: number;
  help: string;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className={`result-section tone-${tone}`}>
      <div className="result-section-head">
        <div className="result-section-title">
          <span className="result-section-icon">{icon}</span>
          <h3>{title}</h3>
          <span className="pill count-pill">{count}</span>
        </div>
        {collapsible && (
          <button className="ghost btn-sm" type="button" onClick={onToggle}>
            {collapsed ? "Show" : "Hide"}
          </button>
        )}
      </div>
      <p className="result-section-help">{help}</p>
      {!collapsed && children}
    </section>
  );
}

/** One selectable catalogue candidate — replaces a `<select>` option with
 * something that can actually be scanned: category, description and price
 * each get their own column instead of being squashed into one string. */
function OptionRow({
  row,
  selected,
  onSelect,
}: {
  row: PriceRow;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`option-row${selected ? " selected" : ""}`}
      onClick={onSelect}
    >
      <span className="option-check">{selected ? "✓" : ""}</span>
      <span className="option-category">{categoryLabel(row.category)}</span>
      <span className="option-desc">{describe(row)}</span>
      <span className="option-price">{money(row.listPricePerUnit)}</span>
    </button>
  );
}
