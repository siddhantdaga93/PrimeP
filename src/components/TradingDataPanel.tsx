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
import type { LineUnit } from "../data/types";
import { parseTradingList } from "../lib/tradingParseClient";
import { useAttachments } from "../lib/useAttachments";
import AttachmentDropzone from "./AttachmentDropzone";
import ConfirmModal from "./ConfirmModal";

export type TradingLineOutcome = {
  /** The document's own wording. */
  description: string;
  qty: number;
  unit: LineUnit;
  /** The document's own price, already final per unit. */
  listPrice: number;
  markupPct: number;
};

export type TradingOutcome = {
  lines: TradingLineOutcome[];
  ignoredCount: number;
};

type Props = {
  onApply: (outcome: TradingOutcome) => void;
  onCancel: () => void;
};

type Phase = "input" | "confirming" | "parsing";

export default function TradingDataPanel({ onApply, onCancel }: Props) {
  const [phase, setPhase] = useState<Phase>("input");
  const [input, setInput] = useState("");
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
    const outcome = await parseTradingList(input, attachments);
    if (!outcome.ok) {
      setError(outcome.error);
      setPhase("input");
      return;
    }

    // Straight through — nothing is looked up, matched or second-guessed
    // against our own catalogue. Every row becomes a plain line carrying the
    // document's own wording, quantity, unit and price; the rep edits any of
    // it in the quote afterward. Interpretation is the enquiry tab's job.
    onApply({
      lines: outcome.lines.map((line) => ({
        description: line.description,
        qty: line.qty > 0 ? line.qty : 1,
        unit: line.unit ?? "NOS",
        listPrice: line.price,
        markupPct: 0,
      })),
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
        confidently can be, kept as-is otherwise, but never left out. Set each
        line's discount or markup afterward, in the quote itself.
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
