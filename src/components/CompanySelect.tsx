import { COMPANY_OPTIONS, type CompanyKey } from "../lib/companies";

type Props = {
  company: CompanyKey;
  onChange: (company: CompanyKey) => void;
};

export default function CompanySelect({ company, onChange }: Props) {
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
    </div>
  );
}
