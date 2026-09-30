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
  /** Replaces the plain "Quotation Generator" title — the editor makes it a choice. */
  title?: ReactNode;
  /** At the far right, past the account chip: the editor's summary toggle. */
  trailing?: ReactNode;
  /** Omitted when there's no session to act on (e.g. Supabase not configured). */
  account?: {
    rep: string;
    onSwitchRep: () => void;
    onSignOut: () => void;
    signingOut?: boolean;
    onCustomers?: () => void;
  };
};

export default function AppHeader({ children, lead, title, trailing, account }: Props) {
  return (
    <header className="app-header no-print">
      <img className="app-logo" src="/prime_logo.png" alt="Prime Pipes & Fittings" />
      {title ? (
        <div className="sub sub-select">{title}</div>
      ) : (
        <span className="sub">Quotation Generator</span>
      )}
      {/* The lead (the 1-2-3 steps) sits centred in the room between the
          title and the buttons; without one, that room is just a spacer. */}
      <div className="app-header-lead">{lead}</div>
      {/* Its own tighter gap: these buttons are one group (what to do next),
          so they should read as closer to each other than to the logo on one
          side or the account chip on the other — those are different zones,
          not more buttons in the same row. */}
      <div className="app-header-actions">{children}</div>
      {account && (
        <AccountMenu
          rep={account.rep}
          onSwitchRep={account.onSwitchRep}
          onSignOut={account.onSignOut}
          signingOut={account.signingOut}
          onCustomers={account.onCustomers}
        />
      )}
      {/* Last, at the far right, past the account chip. */}
      {trailing && <div className="app-header-trailing">{trailing}</div>}
    </header>
  );
}
