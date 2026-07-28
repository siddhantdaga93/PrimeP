import type { Config } from "../data/types";
import type { Signatory } from "../state/quoteReducer";
import { CUSTOM_TOKEN } from "../state/quoteReducer";

type Props = {
  config: Config;
  signatory: Signatory;
  onChange: (patch: Partial<Signatory>) => void;
};

export default function SignatorySelect({ config, signatory, onChange }: Props) {
  const isCustom = signatory.choice === CUSTOM_TOKEN;
  return (
    <div className="card">
      <h2>Signatory</h2>
      <label className="field">
        Authorised signatory
        <select
          value={signatory.choice}
          onChange={(e) => onChange({ choice: e.target.value })}
        >
          <option value="">— choose —</option>
          {config.signatories.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={CUSTOM_TOKEN}>Custom…</option>
        </select>
      </label>
      {isCustom && (
        <label className="field" style={{ marginTop: 10 }}>
          Custom name
          <input
            value={signatory.custom}
            onChange={(e) => onChange({ custom: e.target.value })}
            placeholder="Full name"
          />
        </label>
      )}
    </div>
  );
}
