// "Quotation Generator" ⇄ "Proforma Invoice Generator" — the header's title,
// made a choice. It reads as the title it always was (same type, same place)
// with a small arrow to say it opens; picking one changes what the document
// is called on the printout and in Past quotes.
import FilterSelect from "./FilterSelect";
import { DOCUMENT_TYPES, DOCUMENT_WORDING, type DocumentType } from "../lib/documentType";

type Props = {
  value: DocumentType;
  onChange: (value: DocumentType) => void;
};

export default function DocTypeSelect({ value, onChange }: Props) {
  return (
    <FilterSelect
      value={value}
      onChange={(v) => onChange(v as DocumentType)}
      ariaLabel="Document type"
      options={DOCUMENT_TYPES.map((t) => ({ value: t, label: DOCUMENT_WORDING[t].generator }))}
      triggerClassName="doc-type-trigger"
    />
  );
}
