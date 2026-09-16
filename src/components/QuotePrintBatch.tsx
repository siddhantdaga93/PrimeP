// Prints one or more archived quotes through the browser's own print dialog,
// where "Save as PDF" is the download.
//
// Why print rather than a PDF library: this is exactly the path the preview's
// "Save as PDF" already takes, so a downloaded quote is the same document the
// customer received — same fonts, same page breaks, real selectable text —
// instead of a screenshot-style re-rendering that would slowly drift from it.
// Several quotes print as one PDF, each starting on a fresh page.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import QuotationPrint from "./QuotationPrint";
import type { QuoteDocument } from "../lib/quoteDocument";

type Props = {
  docs: QuoteDocument[];
  /** Becomes the page title, which the browser uses as the PDF's file name. */
  title: string;
  onDone: () => void;
};

/** Printing before the logo has loaded prints a quote with a blank letterhead. */
function imagesLoaded(root: HTMLElement, timeoutMs = 4000): Promise<void> {
  const pending = Array.from(root.querySelectorAll("img")).filter((img) => !img.complete);
  const all = Promise.all(
    pending.map(
      (img) =>
        new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
        })
    )
  ).then(() => undefined);
  return Promise.race([all, new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
}

export default function QuotePrintBatch({ docs, title, onDone }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const prevTitle = document.title;
    document.title = title;
    // Hides the app itself under @media print, so only these quotes print.
    document.body.classList.add("printing-batch");

    const finish = () => onDone();
    window.addEventListener("afterprint", finish);
    void imagesLoaded(ref.current!).then(() => {
      if (!cancelled) window.print();
    });

    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", finish);
      document.body.classList.remove("printing-batch");
      document.title = prevTitle;
    };
    // Runs once per batch: the parent mounts a fresh instance for each download.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div className="print-batch" ref={ref}>
      {docs.map((d, i) => (
        <div className="print-batch-item" key={i}>
          <QuotationPrint {...d} />
        </div>
      ))}
    </div>,
    document.body
  );
}
