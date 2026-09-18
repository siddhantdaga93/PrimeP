// Import a trading/supplier price list straight into the quote.
//
// Deliberately not "From enquiry" with a flag: a price list isn't a customer's
// wishlist, it's already-priced stock — so there's no rep decision to walk
// through line by line the way EnquiryReview exists for. Every row lands in
// the quote as soon as it's read: matched into our own catalogue wording when
// confident, kept verbatim as a plain line when not, but never dropped —
// trusting the source is the entire point (see api/_prompts/trading.ts).
//
// The one thing worth a rep's attention before it's added is what's about to
// be sent to the model at all — a forgotten attachment means paying for a
// parse that was missing half the list — so that's the only confirmation
// this screen asks for, and it asks before parsing, not after.
import { useState } from "react";
import type { PriceRow, LineUnit } from "../data/types";
import { parseTradingList } from "../lib/tradingParseClient";
import { useAttachments } from "../lib/useAttachments";
import AttachmentDropzone from "./AttachmentDropzone";
import ConfirmModal from "./ConfirmModal";
import { resolveLine } from "../lib/resolve";
import { clampDiscount } from "../lib/pricing";

export type TradingLineOutcome = {
  /** Matched catalogue row for section/description/unit purposes, or null —
   *  see ADD_TRADING_LINE in quoteReducer.ts for what each means. */
  row: PriceRow | null;
  /** Only used when `row` is null. */
  description: string;
  qty: number;
  unit: LineUnit;
  listPrice: number;
  markupPct: number;
};

export type TradingOutcome = {
  lines: TradingLineOutcome[];
  matchedCount: number;
  unmatchedCount: number;
  ignoredCount: number;
};

type Props = {
  prices: PriceRow[];
  onApply: (outcome: TradingOutcome) => void;
  onCancel: () => void;
};

type Phase = "input" | "confirming" | "parsing";

export default function TradingDataPanel({ prices, onApply, onCancel }: Props) {
  const [phase, setPhase] = useState<Phase>("input");
  const [input, setInput] = useState("");
  const [markupInput, setMarkupInput] = useState("");
  const attachmentState = useAttachments();
  const { attachments, error, setError } = attachmentState;

  const hasSomethingToSend = Boolean(input.trim()) || attachments.length > 0;

  /** What's about to be sent, in the rep's own terms — the confirm dialog's
   *  whole job is catching "oh, I forgot to attach the second page". */
  function submittingSummary(): string {
    const parts: string[] = [];
    parts.push(input.trim() ? `the pasted text (${input.trim().length} characters)` : "no pasted text");
    parts.push(
      attachments.length > 0
        ? `${attachments.length} attachment${attachments.length === 1 ? "" : "s"} (${attachments
            .map((a) => a.name)
            .join(", ")})`
        : "no attachments"
    );
    return `Sending: ${parts.join(" and ")}. Continue?`;
  }

  async function runParse() {
    setPhase("parsing");
    setError("");
    const batchMarkup = clampDiscount(Number(markupInput) || 0);
    const outcome = await parseTradingList(input, prices, attachments);
    if (!outcome.ok) {
      setError(outcome.error);
      setPhase("input");
      return;
    }

    const lines: TradingLineOutcome[] = outcome.lines.map((line) => {
      const resolution = resolveLine(line, prices);
      if (resolution.status === "matched") {
        return {
          row: resolution.row,
          description: "",
          qty: resolution.qty,
          unit: resolution.unit,
          listPrice: line.price,
          markupPct: batchMarkup,
        };
      }
      // Ambiguous or unavailable — a price list is meant to be trusted at
      // face value, so this still becomes a line, just a plain one: the
      // document's own wording and price, no catalogue section to group it
      // under. There's no rep decision to make here the way EnquiryReview
      // asks for one, because unlike a customer's enquiry there's no risk of
      // a wrong price reaching anyone — the price is exactly what's typed in.
      return {
        row: null,
        description: line.description || line.raw,
        qty: line.qty > 0 ? line.qty : 1,
        unit: line.unit ?? "NOS",
        listPrice: line.price,
        markupPct: batchMarkup,
      };
    });

    onApply({
      lines,
      matchedCount: lines.filter((l) => l.row !== null).length,
      unmatchedCount: lines.filter((l) => l.row === null).length,
      ignoredCount: outcome.ignored.length,
    });
  }

  const busy = phase === "parsing";

  return (
    <div className="card enquiry-card">
      <h2>Import a trading / supplier price list</h2>
      <p className="enquiry-intro">
        Paste or attach a supplier's own price list. Every priced row is added
        straight to the quote — matched into our usual wording where it
        confidently can be, kept as-is otherwise, but never left out. Set a
        markup below to apply it to the whole batch at once; each line's
        markup can still be changed individually afterward.
      </p>

      <label className="field">
        <span className="cap">Price list</span>
        <textarea
          className="enquiry-input"
          rows={12}
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            "PVC PIPE 4 INCH 6KG          Rs.380/mtr\nPPR ELBOW 90 32MM             Rs.42/pc\nMDPE COUPLER 32MM            Rs.65/pc"
          }
        />
      </label>

      <AttachmentDropzone state={attachmentState} busy={busy} />

      <label className="field" style={{ marginTop: 12, maxWidth: 260 }}>
        <span className="cap">
          Markup % for this batch <span className="optional">(optional)</span>
        </span>
        <input
          type="number"
          min={0}
          max={100}
          value={markupInput}
          disabled={busy}
          placeholder="0"
          onChange={(e) => setMarkupInput(e.target.value)}
        />
      </label>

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
          onClick={() => setPhase("confirming")}
          disabled={busy || !hasSomethingToSend}
        >
          {busy ? "Reading the price list…" : "Read list →"}
        </button>
      </div>

      {phase === "confirming" && (
        <ConfirmModal
          title="Ready to read this price list?"
          message={submittingSummary()}
          confirmLabel="Send it"
          cancelLabel="Go back"
          onConfirm={() => void runParse()}
          onCancel={() => setPhase("input")}
        />
      )}
    </div>
  );
}
