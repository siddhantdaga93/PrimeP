import type { Config } from "../data/types";
import type { Terms } from "../state/quoteReducer";
import { CUSTOM_TOKEN } from "../state/quoteReducer";
import { useTypedField } from "../lib/useTypedField";

type Props = {
  config: Config;
  terms: Terms;
  onChange: (patch: Partial<Terms>) => void;
  notes: string;
  onNotesChange: (value: string) => void;
};

export default function TermsPanel({ config, terms, onChange, notes, onNotesChange }: Props) {
  const typed = useTypedField();
  // Every term prints in capitals, and the preset options are stored that way,
  // so what a rep types into any of them is capitalised to match.
  const upper = (key: keyof Terms) =>
    typed(key, "upper", terms[key] as string, (v) => onChange({ [key]: v }));
  const freightIsCustom = terms.freightChoice === CUSTOM_TOKEN;
  const paymentIsCustom = terms.paymentChoice === CUSTOM_TOKEN;

  return (
    <div className="card">
      <h2>Terms &amp; Conditions</h2>

      <label className="field">
        Freight
        <select
          value={terms.freightChoice}
          onChange={(e) => onChange({ freightChoice: e.target.value })}
        >
          {config.freightOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt === CUSTOM_TOKEN ? "Custom…" : opt}
            </option>
          ))}
          {/* Ensure a custom option exists even if the sheet omits it — same
              fallback as Payment below. */}
          {!config.freightOptions.includes(CUSTOM_TOKEN) && (
            <option value={CUSTOM_TOKEN}>Custom…</option>
          )}
        </select>
      </label>
      {freightIsCustom && (
        <label className="field" style={{ marginTop: 8 }}>
          Custom freight terms
          <textarea
            value={terms.freightCustom}
            onChange={upper("freightCustom")}
          />
        </label>
      )}

      <label className="field" style={{ marginTop: 12 }}>
        Payment
        <select
          value={terms.paymentChoice}
          onChange={(e) => onChange({ paymentChoice: e.target.value })}
        >
          {config.paymentOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt === CUSTOM_TOKEN ? "Custom…" : opt}
            </option>
          ))}
          {/* Ensure a custom option exists even if the sheet omits it. */}
          {!config.paymentOptions.includes(CUSTOM_TOKEN) && (
            <option value={CUSTOM_TOKEN}>Custom…</option>
          )}
        </select>
      </label>
      {paymentIsCustom && (
        <label className="field" style={{ marginTop: 8 }}>
          Custom payment terms
          <textarea
            value={terms.paymentCustom}
            onChange={upper("paymentCustom")}
          />
        </label>
      )}

      <div className="stack" style={{ marginTop: 12 }}>
        <label className="field">
          Insurance
          <input
            value={terms.insurance}
            onChange={upper("insurance")}
          />
        </label>
        <label className="field">
          Delivery
          <input
            value={terms.delivery}
            onChange={upper("delivery")}
          />
        </label>
        <label className="field">
          Inspection
          <input
            value={terms.inspection}
            onChange={upper("inspection")}
          />
        </label>
        <label className="field">
          Unload
          <input
            value={terms.unload}
            onChange={upper("unload")}
          />
        </label>
        <label className="field">
          Validity
          <input
            value={terms.validity}
            onChange={upper("validity")}
          />
        </label>
        <label className="field">
          GST
          <input value={terms.gst} onChange={upper("gst")} />
        </label>
      </div>

      <label className="field" style={{ marginTop: 12 }}>
        <span className="cap">
          Note <span className="optional">(optional)</span>
        </span>
        <textarea
          rows={2}
          value={notes}
          onChange={typed("notes", "sentence", notes, onNotesChange)}
          placeholder="Any additional note to add for the items"
        />
      </label>
    </div>
  );
}
