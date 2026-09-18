// The drag-and-drop zone plus attachment chip list, shared by EnquiryPanel
// and TradingDataPanel. Pure presentation over useAttachments.ts's state —
// this file has no fetch/parse logic of its own.
import type { Attachment } from "../lib/parseClient";
import type { UseAttachments } from "../lib/useAttachments";

type Props = {
  state: UseAttachments;
  busy: boolean;
};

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

export default function AttachmentDropzone({ state, busy }: Props) {
  const {
    attachments,
    dragging,
    fileInputRef,
    acceptedTypes,
    addFiles,
    remove,
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop,
  } = state;

  return (
    <>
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
          accept={acceptedTypes}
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
              <button className="attachment-remove" title="Remove" onClick={() => remove(i)}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
