// Uploading quotes that were generated offline, once Supabase answers again.
//
// Only the decisions live here — the actual save, the storage and the UI are
// passed in — so every branch is unit-testable with fakes.
//
// Rules, each for a reason:
//  - Oldest first, one at a time: Past quotes then shows them in the order
//    they were made, and a flaky connection fails one quote, not a batch.
//  - An item leaves this computer only after the database confirms it.
//  - "Couldn't reach the server" stops the run: the rest wait for next time.
//  - Anything needing a person (someone else changed the same quote; a number
//    that somehow exists already) is flagged and skipped, never overwritten
//    and never renumbered — except a revision's internal "REVISED n", which
//    isn't printed (the printout always says just "REVISED").
import type { OutboxAttention, OutboxItem } from "./outbox";
import { isAuthProblem, isUnreachable } from "./connectivity";
import { QuoteConflictError, QuoteNumberTakenError, type SaveQuoteResult } from "./quotePayload";
import { isRevision, reviseQuote, revisionBase } from "./revision";

export type UploadDeps = {
  save: (item: OutboxItem) => Promise<SaveQuoteResult>;
  numbersStartingWith: (base: string) => Promise<string[]>;
  /** Confirmed by the database: take it off this computer (if unchanged since). */
  remove: (item: OutboxItem) => void;
  mark: (clientRef: string, attention: OutboxAttention) => void;
  /** Store a changed item; returns it as stored (with its new queuedAt). */
  replace: (item: OutboxItem) => OutboxItem;
  onUploaded: (item: OutboxItem, saved: SaveQuoteResult) => void;
};

export type UploadSummary = {
  uploaded: number;
  /** The server stopped answering part-way; the rest are still waiting. */
  stoppedUnreachable: boolean;
  /** The session isn't valid any more; the rest wait for a sign-in. */
  stoppedSignIn: boolean;
  /** Newly flagged as needing a person during this run. */
  attention: number;
};

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function uploadOutbox(items: OutboxItem[], deps: UploadDeps): Promise<UploadSummary> {
  const summary: UploadSummary = { uploaded: 0, stoppedUnreachable: false, stoppedSignIn: false, attention: 0 };
  const queue = items
    .filter((i) => !i.attention)
    .slice()
    .sort((a, b) => a.madeAt.localeCompare(b.madeAt));

  for (const original of queue) {
    let item = original;
    // A revision whose internal number was taken meanwhile gets one retry
    // with the next free "REVISED n".
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const saved = await deps.save(item);
        deps.remove(item);
        deps.onUploaded(item, saved);
        summary.uploaded++;
        break;
      } catch (err) {
        if (isUnreachable(err)) {
          summary.stoppedUnreachable = true;
          return summary;
        }
        if (isAuthProblem(err)) {
          summary.stoppedSignIn = true;
          return summary;
        }
        if (err instanceof QuoteConflictError) {
          deps.mark(item.clientRef, { reason: "conflict", by: err.createdBy, at: err.updatedAt });
          summary.attention++;
          break;
        }
        if (err instanceof QuoteNumberTakenError && attempt === 0 && isRevision(item.quote.quoteNumber)) {
          let taken: string[];
          try {
            taken = await deps.numbersStartingWith(revisionBase(item.quote.quoteNumber));
          } catch (lookupErr) {
            if (isUnreachable(lookupErr)) {
              summary.stoppedUnreachable = true;
              return summary;
            }
            taken = [];
          }
          const renumbered = reviseQuote(revisionBase(item.quote.quoteNumber), item.quote.customer.date, [
            ...taken,
            item.quote.quoteNumber,
          ]).quoteNumber;
          item = deps.replace({ ...item, quote: { ...item.quote, quoteNumber: renumbered } });
          continue;
        }
        if (err instanceof QuoteNumberTakenError) {
          deps.mark(item.clientRef, { reason: "number-taken" });
        } else {
          deps.mark(item.clientRef, { reason: "failed", message: message(err) });
        }
        summary.attention++;
        break;
      }
    }
  }
  return summary;
}
