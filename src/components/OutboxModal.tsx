// The quotes kept on this computer because the server couldn't be reached.
//
// Everything here uploads by itself; this list is for reprinting one, or for
// the rare quote that needs a decision (someone else changed the same quote
// while this one was offline).
import { kindAttnText } from "../lib/kindAttn";
import { useState } from "react";
import type { OutboxItem } from "../lib/outbox";
import { formatDateTime, rupees } from "../lib/format";
import ConfirmModal from "./ConfirmModal";

type Props = {
  items: OutboxItem[];
  offline: boolean;
  onOpen: (item: OutboxItem) => void;
  onDiscard: (item: OutboxItem) => void;
  onKeepMine: (item: OutboxItem) => void;
  onRetry: (item: OutboxItem) => void;
  onClose: () => void;
};

function attentionText(item: OutboxItem): string | null {
  const a = item.attention;
  if (!a) return null;
  if (a.reason === "conflict") {
    return (
      `${a.by || "Someone"} changed this quote in Past quotes${a.at ? ` at ${formatDateTime(a.at)}` : ""} ` +
      "while this version was waiting. Keep yours (it replaces theirs), or keep theirs (yours is discarded)."
    );
  }
  if (a.reason === "number-taken") {
    return "Another quote in Past quotes already has this number, so it couldn't be uploaded.";
  }
  return `Couldn't upload: ${a.message}`;
}

export default function OutboxModal({ items, offline, onOpen, onDiscard, onKeepMine, onRetry, onClose }: Props) {
  const [confirm, setConfirm] = useState<{ item: OutboxItem; kind: "discard" | "theirs" } | null>(null);

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal outbox-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Waiting to upload</h3>
        <p>
          {items.length === 0
            ? "Nothing waiting — every quote is in Past quotes."
            : offline
              ? "Kept safely on this computer. They upload to Past quotes by themselves when the server is back."
              : "Kept on this computer until Past quotes has them."}
        </p>

        {items.length > 0 && (
          <ul className="outbox-list">
            {items.map((item) => {
              const note = attentionText(item);
              const who =
                item.quote.customer?.name?.trim() ||
                kindAttnText(item.quote.customer?.kindAttnTitle, item.quote.customer?.kindAttnName) ||
                "(no customer name)";
              return (
                <li key={item.clientRef} className={note ? "needs-attention" : ""}>
                  <div className="outbox-main">
                    <strong>{item.quote.quoteNumber || "(no number)"}</strong>
                    <span className="outbox-who">{who}</span>
                    <span className="outbox-meta">
                      {rupees(item.quote.totals?.grandTotal ?? 0)} · {item.createdBy || "—"} ·{" "}
                      {formatDateTime(item.madeAt)}
                      {item.kind === "update" ? " · edit of a saved quote" : ""}
                    </span>
                    {note && <span className="outbox-note">{note}</span>}
                  </div>
                  <div className="outbox-actions">
                    <button className="ghost btn-sm" onClick={() => onOpen(item)}>
                      Open
                    </button>
                    {item.attention?.reason === "conflict" && (
                      <>
                        <button className="primary btn-sm" onClick={() => onKeepMine(item)}>
                          Keep mine
                        </button>
                        <button className="ghost btn-sm" onClick={() => setConfirm({ item, kind: "theirs" })}>
                          Keep theirs
                        </button>
                      </>
                    )}
                    {(item.attention?.reason === "failed" || item.attention?.reason === "number-taken") && (
                      <button className="primary btn-sm" onClick={() => onRetry(item)}>
                        Try again
                      </button>
                    )}
                    {item.attention?.reason !== "conflict" && (
                      <button className="ghost btn-sm danger-text" onClick={() => setConfirm({ item, kind: "discard" })}>
                        Discard
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="modal-actions">
          <button className="ghost" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
      </div>

      {confirm && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmModal
            title={confirm.kind === "discard" ? `Discard ${confirm.item.quote.quoteNumber}?` : "Keep their version?"}
            message={
              confirm.kind === "discard"
                ? "It will never reach Past quotes and can't be recovered. If it has already gone to the customer, keep it instead."
                : "Your offline version is discarded and theirs stays in Past quotes. Open yours first if you want to save a PDF of it."
            }
            confirmLabel={confirm.kind === "discard" ? "Discard" : "Keep theirs"}
            cancelLabel="Cancel"
            onConfirm={() => {
              onDiscard(confirm.item);
              setConfirm(null);
            }}
            onCancel={() => setConfirm(null)}
          />
        </div>
      )}
    </div>
  );
}
