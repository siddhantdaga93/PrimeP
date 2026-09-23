// The app bar shared by every full-page screen (editor, enquiry, past quotes).
//
// Extracted because it was duplicated three times and the account menu has to
// appear in all of them — the third copy is exactly where such a control drifts
// out of sync.
import type { ReactNode } from "react";
import AccountMenu from "./AccountMenu";

type Props = {
  /** Screen-specific buttons, rendered right-aligned before the account menu. */
  children?: ReactNode;
  /** Shown beside the title — the editor's step indicator. */
  lead?: ReactNode;
  /** Omitted when there's no session to act on (e.g. Supabase not configured). */
  account?: {
    rep: string;
    onSwitchRep: () => void;
    onSignOut: () => void;
    signingOut?: boolean;
    onAddCustomer?: () => void;
  };
};

export default function AppHeader({ children, lead, account }: Props) {
  return (
    <header className="app-header no-print">
      <img className="app-logo" src="/prime_logo.png" alt="Prime Pipes & Fittings" />
      <span className="sub">Quotation Generator</span>
      {/* The lead (the 1-2-3 steps) sits centred in the room between the
          title and the buttons; without one, that room is just a spacer. */}
      <div className="app-header-lead">{lead}</div>
      {children}
      {account && (
        <AccountMenu
          rep={account.rep}
          onSwitchRep={account.onSwitchRep}
          onSignOut={account.onSignOut}
          signingOut={account.signingOut}
          onAddCustomer={account.onAddCustomer}
        />
      )}
    </header>
  );
}
