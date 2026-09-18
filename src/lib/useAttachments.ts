// State and drag/drop handling for a screen that accepts pasted text plus a
// handful of image/PDF attachments — shared by EnquiryPanel and
// TradingDataPanel, which otherwise had this logic duplicated verbatim.
import { useRef, useState, type DragEvent } from "react";
import { fileToAttachment, type Attachment } from "./parseClient";

const ACCEPTED_TYPES = "image/*,application/pdf";

export function useAttachments() {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Counts nested enter/leave pairs so a drag over a child element inside the
  // dropzone doesn't read as leaving it — the browser fires dragleave on the
  // child before dragenter on the parent, and without a counter that flickers
  // `dragging` off and straight back on.
  const dragCounter = useRef(0);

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

  function remove(index: number) {
    setAttachments((prev) => prev.filter((_, j) => j !== index));
  }

  function onDragEnter(e: DragEvent) {
    e.preventDefault();
    dragCounter.current += 1;
    if (e.dataTransfer.types.includes("Files")) setDragging(true);
  }
  function onDragOver(e: DragEvent) {
    e.preventDefault(); // required for onDrop to fire
  }
  function onDragLeave(e: DragEvent) {
    e.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setDragging(false);
    }
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragCounter.current = 0;
    setDragging(false);
    void addFiles(e.dataTransfer.files);
  }

  return {
    attachments,
    dragging,
    error,
    setError,
    fileInputRef,
    acceptedTypes: ACCEPTED_TYPES,
    addFiles,
    remove,
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop,
  };
}

export type UseAttachments = ReturnType<typeof useAttachments>;
