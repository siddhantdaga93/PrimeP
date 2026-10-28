import { COMPANY_OPTIONS, type CompanyKey } from "../lib/companies";

type Props = {
  company: CompanyKey;
  onChange: (company: CompanyKey) => void;
  /**
   * Why the company is held still, once the quote has a number of its own. The
   * drop-down still opens; choosing another company asks the app to offer a
   * copy instead of changing this one.
   */
  lockedNote?: string;
};

export default function CompanySelect({ company, onChange, lockedNote }: Props) {
  return (
    <div className="card">
      <h2>Company</h2>
      <label className="field">
        Issuing entity
        <select value={company} onChange={(e) => onChange(e.target.value as CompanyKey)}>
          {COMPANY_OPTIONS.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
      {lockedNote && <span className="field-info">{lockedNote} To use another company, make a copy.</span>}
    </div>
  );
}
