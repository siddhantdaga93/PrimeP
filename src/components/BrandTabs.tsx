import { BRAND_OPTIONS, type BrandKey } from "../data/categoryConfig";

type Props = {
  brand: BrandKey;
  onChange: (brand: BrandKey) => void;
};

// Which catalogue the LineBuilder's Category dropdown draws from — PPF's own
// manufactured range, or a traded brand (Spectra). More brands are added by
// extending BRAND_OPTIONS + tagging their categories, no change needed here.
export default function BrandTabs({ brand, onChange }: Props) {
  return (
    <div className="card">
      <h2>Catalogue</h2>
      <div className="btn-row">
        {BRAND_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            className={opt.key === brand ? "primary" : "ghost"}
            onClick={() => onChange(opt.key)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
