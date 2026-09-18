import type { Customer } from "../state/quoteReducer";
import {
  type SavedCustomer,
  distinctValues,
  findCustomerByName,
} from "../lib/customerHistory";

type Props = {
  customer: Customer;
  onChange: (field: keyof Customer, value: string) => void;
  onAutofill: (record: SavedCustomer) => void;
  history: SavedCustomer[];
  quoteNumber: string;
  quoteNumberPlaceholder: string;
  onQuoteNumber: (value: string) => void;
  errors?: Partial<Record<keyof Customer, boolean>>;
};

export default function CustomerBlock({
  customer,
  onChange,
  onAutofill,
  history = [],
  quoteNumber,
  quoteNumberPlaceholder,
  onQuoteNumber,
  errors,
}: Props) {
  // When the typed/selected name exactly matches a saved customer, offer to fill
  // the rest (only if those fields are still empty — never clobber typed data).
  function handleNameChange(value: string) {
    onChange("name", value);
    const match = findCustomerByName(history, value);
    if (
      match &&
      !customer.address.trim() &&
      !customer.city.trim() &&
      !customer.mobile.trim() &&
      !customer.gst.trim()
    ) {
      onAutofill(match);
    }
  }

  return (
    <div className="card">
      <h2>Customer</h2>

      {/* Autocomplete sources built from previously-saved customers. */}
      <datalist id="dl-names">
        {distinctValues(history, "name").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="dl-cities">
        {distinctValues(history, "city").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="dl-states">
        {distinctValues(history, "state").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="dl-pincodes">
        {distinctValues(history, "pincode").map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>

      <div className="grid2">
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span className="cap">Customer Name</span>
          <input
            id="customer-name"
            list="dl-names"
            value={customer.name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="e.g. ABC Traders (M/S added automatically)"
            className={errors?.name ? "invalid" : ""}
          />
        </label>

        <div className="kind-attn-row" style={{ gridColumn: "1 / -1" }}>
          <label className="field" style={{ width: 90 }}>
            <span className="cap">
              Kind Attn <span className="optional">(optional)</span>
            </span>
            <select
              value={customer.kindAttnTitle}
              onChange={(e) => onChange("kindAttnTitle", e.target.value)}
            >
              <option value="">—</option>
              <option value="Mr">Mr</option>
              <option value="Mrs">Mrs</option>
              <option value="Ms">Ms</option>
            </select>
          </label>
          <label className="field" style={{ flex: 1 }}>
            <span className="cap">&nbsp;</span>
            <input
              value={customer.kindAttnName}
              onChange={(e) => onChange("kindAttnName", e.target.value)}
              placeholder="e.g. Nikhilesh"
            />
          </label>
        </div>

        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span className="cap">Address</span>
          <textarea
            value={customer.address}
            onChange={(e) => onChange("address", e.target.value)}
            placeholder="e.g. 12, MG Road"
            rows={2}
            className={errors?.address ? "invalid" : ""}
          />
        </label>
        <div className="grid4" style={{ gridColumn: "1 / -1" }}>
          <label className="field">
            <span className="cap">City</span>
            <input
              list="dl-cities"
              value={customer.city}
              onChange={(e) => onChange("city", e.target.value)}
            />
          </label>
          <label className="field">
            <span className="cap">State</span>
            <input
              list="dl-states"
              value={customer.state}
              onChange={(e) => onChange("state", e.target.value)}
            />
          </label>
          {/* Not marked "(optional)" on purpose — it's the normal thing to fill
              in, it just no longer blocks Generate when it's missing. */}
          <label className="field">
            <span className="cap">Pincode</span>
            <input
              list="dl-pincodes"
              value={customer.pincode}
              onChange={(e) => onChange("pincode", e.target.value)}
            />
          </label>
          <label className="field">
            <span className="cap">
              Mobile <span className="optional">(optional)</span>
            </span>
            <input
              value={customer.mobile}
              onChange={(e) => onChange("mobile", e.target.value)}
            />
          </label>
        </div>
        <div className="grid3" style={{ gridColumn: "1 / -1" }}>
          <label className="field">
            <span className="cap">
              Customer GST <span className="optional">(optional)</span>
            </span>
            <input
              value={customer.gst}
              onChange={(e) => onChange("gst", e.target.value)}
            />
          </label>
          <label className="field">
            <span className="cap">Quote No.</span>
            <input
              value={quoteNumber}
              onChange={(e) => onQuoteNumber(e.target.value)}
              // Blank is fine — Generate uses this next free number. Saying
              // "e.g." made it read like an example rather than the number
              // the quote will actually get.
              placeholder={`Next: ${quoteNumberPlaceholder}`}
            />
          </label>
          <label className="field">
            <span className="cap">Date</span>
            <input
              value={customer.date}
              onChange={(e) => onChange("date", e.target.value)}
              placeholder="dd.mm.yyyy"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
