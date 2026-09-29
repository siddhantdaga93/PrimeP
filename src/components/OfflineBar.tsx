// The strip across the top that says what's going on with the server and with
// quotes waiting on this computer. Shown only when there's something to say.
import type { OutboxItem } from "../lib/outbox";
import type { SyncNotice } from "../lib/useOffline";
import { formatDateTime } from "../lib/format";

type Props = {
  offline: boolean;
  notice: SyncNotice;
  outbox: OutboxItem[];
  /** When the prices in use were stored on this computer (offline only). */
  pricesFrom?: string;
  onOpenOutbox: () => void;
  onSignInAgain: () => void;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export default function OfflineBar({ offline, notice, outbox, pricesFrom, onOpenOutbox, onSignInAgain }: Props) {
  const waiting = outbox.length;
  const attention = outbox.filter((i) => i.attention).length;

  const waitingButton =
    waiting > 0 ? (
      <button className={"offline-bar-count" + (attention ? " has-attention" : "")} onClick={onOpenOutbox}>
        ⏳ {waiting} waiting to upload{attention ? ` · ${attention} need${attention === 1 ? "s" : ""} a look` : ""}
      </button>
    ) : null;

  if (notice.kind === "needs-sign-in") {
    return (
      <div className="offline-bar warn no-print" role="status">
        <span>
          <strong>The server is back, but this sign-in has expired.</strong> Sign in again to upload{" "}
          {waiting > 0 ? plural(waiting, "waiting quote", "waiting quotes") : "your work"} — they stay safe on this
          computer meanwhile.
        </span>
        <button className="offline-bar-action" onClick={onSignInAgain}>
          Sign in again
        </button>
        {waitingButton}
      </div>
    );
  }

  if (offline) {
    return (
      <div className="offline-bar warn no-print" role="status">
        <span>
          <strong>Working offline</strong> — the server can't be reached. Quotes are saved on this computer and
          upload by themselves when it's back.
          {pricesFrom ? ` Prices as of ${formatDateTime(pricesFrom)}.` : ""}
        </span>
        {waitingButton}
      </div>
    );
  }

  if (notice.kind === "uploading") {
    return (
      <div className="offline-bar info no-print" role="status">
        <span>Uploading {plural(notice.count, "quote", "quotes")} made offline to Past quotes…</span>
      </div>
    );
  }

  if (notice.kind === "uploaded") {
    return (
      <div className="offline-bar ok no-print" role="status">
        <span>
          ✓ {plural(notice.count, "quote", "quotes")} made offline {notice.count === 1 ? "is" : "are"} now in Past
          quotes.
        </span>
        {waitingButton}
      </div>
    );
  }

  if (waiting > 0) {
    return (
      <div className={"offline-bar no-print " + (attention ? "warn" : "info")} role="status">
        <span>
          {attention
            ? "Some quotes made offline couldn't be uploaded and need a decision."
            : "Quotes made offline are waiting to upload."}
        </span>
        {waitingButton}
      </div>
    );
  }

  return null;
}
