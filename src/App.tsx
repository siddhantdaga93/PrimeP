import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { LineItem, PriceRow } from "./data/types";
import { loadSeed } from "./data/sheet";
import { loadCachedCatalogue, loadCatalogue, type CatalogueResult } from "./data/catalogue";
import {
  defaultDescription,
  makeInitialState,
  persistedQuote,
  quoteReducer,
  resolvedFreight,
  resolvedPayment,
  resolvedSignatory,
  validateForGenerate,
  type Customer,
  type PersistedQuote,
} from "./state/quoteReducer";
import {
  getCustomerHistory,
  saveCustomer,
  type SavedCustomer,
} from "./lib/customerHistory";
import { loadDraft, saveDraft, clearDraft, draftHasContent } from "./lib/draft";
import { nextQuoteNumber as localNextQuoteNumber, commitQuoteNumber } from "./lib/quoteNumber";
import {
  supabase,
  supabaseConfigured,
  getRepName,
  setRepName,
  clearLocalSession,
} from "./lib/supabase";
import { callWithTimeout } from "./lib/retry";
import { isValidRep, signatoryAfterRepSwitch, signatoryForRestoredDraft } from "./lib/repName";
import { isRevision, printedQuoteNumber, reviseQuote, revisionBase } from "./lib/revision";
import {
  checkChosenNumber,
  companyLockedReason,
  companyPrefixes,
  identityIsFinal,
  numberForRestoredDraft,
  parseQuoteNumber,
  type NumberCheck,
} from "./lib/quoteNumbering";
import { quoteSnapshot } from "./lib/quoteSnapshot";
import { rupees, todayDDMMYYYY } from "./lib/format";
import { cleanGst, cleanMobile, cleanPincode, dateProblem, gstProblem, mobileProblem, pincodeProblem } from "./lib/fieldFormat";
import { lookupPincode, isValidPincode } from "./lib/pincode";
import { NO_LINE_FILTERS, type LineFilters } from "./lib/lineFilters";
import {
  saveQuote,
  loadQuote,
  nextQuoteNumber as dbNextQuoteNumber,
  QuoteConflictError,
  QuoteNumberTakenError,
  quoteNumbersStartingWith,
  numbersWithSequence,
} from "./lib/quotesRepo";
import { isUnreachable, TimeoutError } from "./lib/connectivity";
import {
  claimOfflineNumber,
  isOfflineSeries,
  loadDevice,
  newClientRef,
  NoDeviceCodeError,
  peekOfflineNumber,
} from "./lib/offlineNumber";
import {
  markOutboxAttention,
  putOutboxItem,
  removeOutboxItem,
  type OutboxItem,
} from "./lib/outbox";
import { useOffline } from "./lib/useOffline";
import OfflineBar from "./components/OfflineBar";
import OutboxModal from "./components/OutboxModal";
import type { BrandKey } from "./data/categoryConfig";
import CustomerBlock from "./components/CustomerBlock";
import BrandTabs from "./components/BrandTabs";
import LineBuilder from "./components/LineBuilder";
import LinesTable from "./components/LinesTable";
import TermsPanel from "./components/TermsPanel";
import CompanySelect from "./components/CompanySelect";
import NumberCheckModal from "./components/NumberCheckModal";
import CompanyCopyModal from "./components/CompanyCopyModal";
import DiscountPanel from "./components/DiscountPanel";
import Totals from "./components/Totals";
import ConfirmModal from "./components/ConfirmModal";
import EnquiryPanel, { type EnquiryOutcome } from "./components/EnquiryPanel";
import TradingDataPanel, { type TradingOutcome } from "./components/TradingDataPanel";
import QuotationPrint, { type ResolvedTerms } from "./components/QuotationPrint";
import LoginScreen from "./components/LoginScreen";
import QuotesList from "./components/QuotesList";
import AppHeader from "./components/AppHeader";
import AccountMenu from "./components/AccountMenu";
import RepPicker from "./components/RepPicker";
import CustomersList from "./components/CustomersList";
import EditorColumns, { EditorPanelToggle, useEditorPanel } from "./components/EditorColumns";
import DocTypeSelect from "./components/DocTypeSelect";
import { useCustomerDirectory } from "./lib/useCustomerDirectory";
import { customerFields } from "./lib/customerRecord";
import StepIndicator from "./components/StepIndicator";
import HeaderMenu from "./components/HeaderMenu";
import { COMPANIES, COMPANY_OPTIONS, type CompanyKey } from "./lib/companies";
import { isLegacyLayout } from "./lib/quoteDocument";
import {
  newQuoteNeedsConfirm,
  restorableMode,
  type EditIntent,
  type SaveState,
} from "./lib/quoteFlow";

type Mode = "edit" | "preview" | "enquiry" | "trading" | "quotes" | "customers";
/** How a save to Past quotes ended. "unreachable" = no answer: offer to save offline. */
type SaveOutcome = "saved" | "failed" | "taken" | "unreachable";
type PendingLine = { row: PriceRow; unit: LineItem["unit"]; qty: number };

/** What the "Can't generate yet" banner says for each thing validateForGenerate reports. */
const MISSING_TEXT: Record<string, string> = {
  "At least one line item": "No items added",
};

/**
 * How long to wait for Supabase to confirm a sign-out before giving up on it.
 *
 * Shorter than sign-in's 15s: signing out has an unconditional local fallback
 * (see doSignOut), so there's nothing to gain from waiting as long — only a
 * rep standing at a shared machine wondering why "Sign out" hasn't done
 * anything yet.
 */
const SIGN_OUT_TIMEOUT_MS = 8_000;

export default function App() {
  // Seed synchronously so the app renders instantly, then refresh from the Sheet.
  const seed = useMemo(() => loadSeed(), []);
  const [prices, setPrices] = useState<PriceRow[]>(seed.prices);
  const [load, setLoad] = useState<CatalogueResult>({
    prices: seed.prices,
    config: seed.config,
    source: "seed",
  });
  // Suggested next quote number. Falls back to the old per-device counter when
  // Supabase isn't reachable; the database version is the one that stops two
  // laptops both issuing quote 1.
  const [quoteNumberPlaceholder, setQuoteNumberPlaceholder] = useState(() =>
    localNextQuoteNumber()
  );
  // Read the draft exactly once — the reducer initialiser and savedQuoteId below
  // must agree on the same envelope, or a restored quote could keep its content
  // while forgetting it was an edit of an archived one.
  const restored = useMemo(() => {
    const blank = makeInitialState(seed.config);
    const draft = loadDraft();
    return draftHasContent(draft, blank) ? draft : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialise from that draft if there was one, else a fresh quote.
  const [state, dispatch] = useReducer(quoteReducer, seed.config, (cfg) => {
    const base = makeInitialState(cfg);
    if (!restored) return base;
    return {
      // Through RESTORE, not a bare spread over a fresh quote: RESTORE fills
      // in fields a draft from an older build lacks — above all a line's
      // stored figures, which a spread would have left undefined.
      ...quoteReducer(base, { type: "RESTORE", payload: restored.quote }),
      config: cfg,
      // A number left in a draft by a failed Generate, or one for another
      // company, is dropped so Generate takes the next free one.
      quoteNumber: numberForRestoredDraft(restored.quote.quoteNumber, restored.quote.company, {
        savedQuoteId: restored.savedQuoteId,
      }),
      // A signatory left over from a stale draft — an earlier tab, a reload,
      // a shift change on a shared computer — must not silently carry over
      // as whoever was last signed in. See signatoryForRestoredDraft.
      signatory: signatoryForRestoredDraft(restored.quote.signatory, getRepName()),
    };
  });
  // A refresh lands the rep back on the step they were on (see DraftView).
  const [mode, setModeRaw] = useState<Mode>(() => restored?.view?.mode ?? "edit");
  /**
   * Switch screens *and* leave a browser-history entry behind, so the
   * browser's own Back button steps back through the app's screens (editor →
   * preview → past quotes …) instead of leaving the app on the very first
   * press — which, with no history entries of our own, is exactly what it did
   * (landing wherever the tab was before this app: often a search results
   * page, sometimes a blank new-tab page).
   *
   * The URL itself is left untouched (`pushState`'s third argument is
   * omitted) — this is a virtual stack for in-app screens, not routing, and
   * changing the URL would need server-side rewrites this app doesn't have to
   * keep a refresh working.
   *
   * Every existing `setMode(...)` call site gets this for free by virtue of
   * calling through this wrapper rather than the raw setter — see the
   * popstate effect below, which calls `setModeRaw` directly so that
   * *consuming* a history entry never pushes a new one on top of itself.
   */
  const setMode = useCallback((next: Mode) => {
    setModeRaw(next);
    window.history.pushState({ mode: next }, "");
  }, []);
  const [triedGenerate, setTriedGenerate] = useState(false);
  const [history, setHistory] = useState<SavedCustomer[]>(() =>
    getCustomerHistory()
  );
  const [pendingLine, setPendingLine] = useState<PendingLine | null>(null);
  const [brand, setBrand] = useState<BrandKey>("PPF");
  // Line items table filter — deliberately lifted up here rather than kept
  // local to LinesTable: that component unmounts whenever mode switches to
  // "preview", which would otherwise silently clear a rep's filter every time
  // they flip over to check the total. Reset alongside every other
  // per-quote UI state whenever the lines underneath it get swapped out
  // wholesale (a new quote, or a different saved quote opened) — see
  // resetQuote/openSavedQuote/startDuplicate.
  const [lineFilters, setLineFilters] = useState<LineFilters>(NO_LINE_FILTERS);
  // Is there a Supabase session? null = still checking. Signed in = a session,
  // or signed in offline (see useOffline below).
  const [hasSession, setHasSession] = useState<boolean | null>(
    supabaseConfigured ? null : true
  );
  // Set once a quote has been saved, so later saves update it instead of
  // inserting a duplicate. Restored from the draft so a crash mid-edit doesn't
  // turn the next save into a duplicate insert.
  const [savedQuoteId, setSavedQuoteId] = useState<string | null>(
    restored?.savedQuoteId ?? null
  );
  // The archive's updated_at when this quote was loaded — used in Step 5 to
  // detect that someone else changed it while it was open.
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | null>(
    restored?.baseUpdatedAt ?? null
  );
  /**
   * This quote's own id for saving (client_ref). It makes saving the same
   * quote twice land as one record — a retry after a lost reply, an upload
   * from the offline outbox — and keys the quote in the outbox. A fresh one
   * wherever the quote on screen becomes a different record (new, duplicate,
   * revision, opened from Past quotes): see freshIdentity.
   */
  const [clientRef, setClientRef] = useState<string>(() => restored?.clientRef ?? newClientRef());
  const clientRefNow = useRef(clientRef);
  clientRefNow.current = clientRef;
  /** Review: the save got no answer — offer Try again / Save on this computer. */
  const [offerOffline, setOfferOffline] = useState(false);
  const [outboxOpen, setOutboxOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  /**
   * True from pressing Generate until the save has an answer. Generate waits
   * for it now — Done is only shown for a quote that's really in Past quotes —
   * and the ref stops a double click from saving twice before React has
   * re-rendered the disabled button.
   */
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [confirmNewQuote, setConfirmNewQuote] = useState(false);
  /**
   * The number the rep chose isn't the next free one. Asked when they press
   * Review, and again at Generate only if something has changed since.
   */
  const [numberCheck, setNumberCheck] = useState<{
    check: Exclude<NumberCheck, { kind: "auto" } | { kind: "ok" }>;
    typed: string;
    company: CompanyKey;
    stage: "review" | "generate";
  } | null>(null);
  /** A skip or gap the rep has already said yes to at Review: not asked twice. */
  const acknowledgedNumber = useRef<{ typed: string; suggested: string } | null>(null);
  const checkingNumberRef = useRef(false);
  /** The Company was changed on a quote whose number is final: offer a copy instead. */
  const [companyPrompt, setCompanyPrompt] = useState<CompanyKey | null>(null);
  const [saveError, setSaveError] = useState("");
  /** Set when another rep saved this quote while it was open. */
  const [conflict, setConflict] = useState<{ by: string; at: string } | null>(null);
  const [confirmDiscardMine, setConfirmDiscardMine] = useState(false);
  // Opening a saved quote is a *read*, tracked separately from the save state so
  // a failed open can't masquerade as a failed save.
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState("");
  /**
   * What importing a trading list just did, shown once on the editor after
   * it lands there — there's no per-line review step for this flow (see
   * TradingDataPanel's header comment), so this is the only place a rep sees
   * how many lines matched our catalogue vs. came in as plain custom lines.
   */
  const [tradingSummary, setTradingSummary] = useState<TradingOutcome | null>(null);
  /**
   * True while looking at a quote that came out of the archive, which is what
   * turns the preview's "Back to editor" into "Revise". It can't be inferred
   * from `savedQuoteId` — that's also set right after Generate, and stepping
   * back into the editor from a quote you just generated is plain editing, not
   * a revision.
   */
  const [openedFromArchive, setOpenedFromArchive] = useState(
    () => restored?.view?.openedFromArchive ?? false
  );
  const [editIntent, setEditIntent] = useState<EditIntent | null>(
    () => restored?.view?.editIntent ?? null
  );
  /**
   * The quote exactly as last generated, or as opened from the archive. The
   * preview only offers Save as PDF / Print while what's on screen still
   * matches it — see quoteSnapshot.ts for why.
   */
  const [generatedSnapshot, setGeneratedSnapshot] = useState<string | null>(() =>
    // Restored as generated only if it still is: the draft remembers the flag,
    // and the quote it restores is the one that was on screen. (If restoring
    // changed anything — a stale signatory — it's simply back to Review.)
    restored?.view?.generated ? quoteSnapshot(persistedQuote(state)) : null
  );

  // Which rep is at this browser. Held in state, not read from localStorage at
  // each call site, so the header updates the moment it changes.
  const [rep, setRep] = useState(() => getRepName());

  // The summary column (Totals and Terms): its toggle is in the top bar, the
  // column itself is in the editor, so the state lives up here.
  const editorPanel = useEditorPanel();

  const offlineState = useOffline({
    hasSession: hasSession === true,
    rep,
    // A quote made offline reached Past quotes. If it's the one on screen, it
    // now has a record there: later saves update it instead of adding another.
    onUploaded: (item, saved) => {
      if (item.clientRef !== clientRefNow.current) return;
      setSavedQuoteId(saved.id);
      setBaseUpdatedAt(saved.updatedAt);
      setSaveState((s) => (s === "queued" ? "saved" : s));
    },
  });
  const offline = offlineState.offline;
  // Bumped when quotes made offline finish uploading, so Past quotes reloads.
  const [archiveVersion, setArchiveVersion] = useState(0);
  useEffect(() => {
    if (offlineState.notice.kind === "uploaded") setArchiveVersion((v) => v + 1);
  }, [offlineState.notice]);
  const signedIn: boolean | null =
    hasSession === null ? null : hasSession || offlineState.offlineAuth;
  const [repPickerOpen, setRepPickerOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  /** True while a sign-out attempt is in flight — see doSignOut. */
  const [signOutBusy, setSignOutBusy] = useState(false);
  /** What to tell the rep on the login screen once sign-out lands, good or bad. */
  const [signOutNotice, setSignOutNotice] = useState<
    { kind: "ok" | "warn"; text: string } | null
  >(null);

  // Resolve the session before deciding what to render, and follow sign-out.
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setHasSession(Boolean(data.session));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session));
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Make the browser's Back button step back through the app's own screens.
  //
  // Two parts: stamp the *current* history entry with today's mode as soon as
  // the app is up, so the very first Back press (before any setMode call has
  // pushed anything) has something to restore instead of an empty state — and
  // listen for popstate so consuming that entry (or a later pushed one) moves
  // `mode` back without pushing yet another entry on top of itself, which
  // would make Back a no-op.
  useEffect(() => {
    window.history.replaceState({ mode }, "");
    // Deliberately once, on mount — this is the starting baseline, not meant
    // to re-stamp on every mode change (setMode's pushState already does that).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    function onPopState(e: PopStateEvent) {
      const s = e.state as { mode?: Mode } | null;
      if (s?.mode) setModeRaw(s.mode);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const refreshCatalogue = useCallback(() => {
    loadCatalogue()
      .then((result) => {
        setPrices(result.prices);
        setLoad(result);
        dispatch({ type: "SET_CONFIG", config: result.config });
      })
      .catch((err: unknown) => {
        // loadCatalogue is written not to throw, so this is a backstop rather
        // than an expected path — but without it a defect in that promise chain
        // is an invisible unhandled rejection, and Retry silently does nothing.
        setPrices(seed.prices);
        setLoad({
          prices: seed.prices,
          config: seed.config,
          source: "seed",
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }, [seed]);

  // The catalogue needs a session (RLS), so load it only once signed in.
  // Offline, it's the copy stored on this computer — unless live prices are
  // already loaded, which are at least as fresh. Back online, it reloads.
  const loadSource = useRef(load.source);
  loadSource.current = load.source;
  useEffect(() => {
    if (!signedIn) return;
    if (!offline) {
      refreshCatalogue();
      return;
    }
    if (loadSource.current === "supabase") return;
    const result = loadCachedCatalogue();
    setPrices(result.prices);
    setLoad(result);
    dispatch({ type: "SET_CONFIG", config: result.config });
  }, [signedIn, offline, refreshCatalogue]);

  // The shared customer list behind Customer Name's suggestions. Also needs a
  // session; until it arrives (or if it can't), suggestions come from this
  // browser's past quotes alone.
  const directory = useCustomerDirectory(!signedIn ? "off" : offline ? "offline" : "online");

  // While stuck on fallback prices, keep trying quietly — on returning to the
  // tab and once a minute — so a blip that outlasts loadCatalogue's own retries
  // still clears the banner without anyone having to notice it and click Retry.
  const onFallback = load.source === "cache" || (load.source === "seed" && Boolean(load.error));
  useEffect(() => {
    if (!signedIn || !onFallback || offline) return;
    const retry = () => {
      if (document.visibilityState === "visible") refreshCatalogue();
    };
    const timer = window.setInterval(retry, 60_000);
    window.addEventListener("focus", retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", retry);
    };
  }, [signedIn, onFallback, offline, refreshCatalogue]);

  // The rep who signs in is the one who signs the quote, so the signatory comes
  // from the login rather than being picked again on every quote. Only fills a
  // blank one — a quote loaded from the archive keeps whoever signed it.
  useEffect(() => {
    if (!signedIn) return;
    if (rep && !resolvedSignatory(state.signatory)) {
      dispatch({ type: "SET_SIGNATORY", patch: { choice: rep, custom: "" } });
    }
  }, [signedIn, rep, state.signatory]);

  /**
   * Switching rep also moves the signatory — but only when the quote is unsigned
   * or signed by the outgoing rep, so opening a colleague's archived quote and
   * then switching doesn't silently re-sign their work as you.
   */
  function changeRep(name: string) {
    const next = signatoryAfterRepSwitch(rep, name, state.signatory);
    setRepName(name);
    setRep(name);
    if (next !== state.signatory) dispatch({ type: "SET_SIGNATORY", patch: next });
    setRepPickerOpen(false);
  }

  async function doSignOut() {
    // Only the confirm dialog's busy flag; the dialog itself stays up until
    // this resolves, so a rep sees "Signing out…" rather than the dialog
    // vanishing and then apparently nothing happening for up to 8s.
    setSignOutBusy(true);
    setSignOutNotice(null);

    // scope:"local" is load-bearing, not a tidy-up. supabase-js defaults to
    // scope:"global", which revokes every refresh token belonging to the
    // account — and the whole team shares one account. One rep signing out at
    // the end of their shift would quietly log out all the others as soon as
    // their access tokens next refreshed, dropping them on the login screen
    // mid-quote. This ends only this browser's session.
    //
    // Bounded and never allowed to fail silently: supabase-js's signOut always
    // makes a real request and only clears the local session once that
    // resolves, so during an Auth-side outage (this app has already hit one)
    // it would otherwise hang forever with the rep still signed in and no way
    // off the shared machine. Whatever the network does, the local session is
    // cleared unconditionally below — the network attempt only decides which
    // message the rep sees, never whether they're actually signed out here.
    const client = supabase;
    const attempt = client
      ? await callWithTimeout(() => client.auth.signOut({ scope: "local" }), SIGN_OUT_TIMEOUT_MS)
      : { ok: true as const, value: { error: null } };

    // Nothing else local is cleared. Signing out ends a session; it shouldn't
    // destroy an in-progress quote, the offline price cache, or the rep name
    // (which pre-selects the login dropdown next time).
    clearLocalSession();
    setHasSession(false);
    // Forgets the password kept in memory for reconnecting. Quotes waiting to
    // upload stay on this computer and go at the next sign-in here.
    offlineState.reset();

    setConfirmSignOut(false);
    setSignOutBusy(false);
    setSignOutNotice(
      attempt.ok && !attempt.value.error
        ? { kind: "ok", text: "Signed out." }
        : {
            kind: "warn",
            text:
              "Signed out on this device. Couldn't confirm it with the server just now — " +
              "that's fine, it doesn't affect anyone else's session, and doesn't need retrying.",
          }
    );
  }

  // The stored rep name can be missing (fresh browser, cleared storage) or stale
  // (removed from the signatory list). Either way the quote can't be signed and
  // — with no signatory control in the editor — Generate is unblockable. Wait
  // for the real signatory list before judging; the seed one is empty.
  const repIsValid = isValidRep(rep, state.config.signatories);
  const mustPickRep =
    signedIn === true && state.config.signatories.length > 0 && !repIsValid;

  // Stored on the quote, never re-derived here — see QuoteState.totals.
  const totals = state.totals;
  const validation = validateForGenerate(state);
  const currentSnapshot = useMemo(() => quoteSnapshot(persistedQuote(state)), [state]);
  const isGenerated = generatedSnapshot !== null && generatedSnapshot === currentSnapshot;

  // Autosave the in-progress quote on every change (survives refresh / crash),
  // along with which step the rep is on.
  useEffect(() => {
    saveDraft({
      v: 2,
      savedQuoteId,
      baseUpdatedAt,
      clientRef,
      // persistedQuote rather than a hand-picked field list, so a field added
      // to the quote (stored totals, letterhead) can't be silently left out
      // of the draft.
      quote: persistedQuote(state),
      view: { mode: restorableMode(mode), generated: isGenerated, openedFromArchive, editIntent },
    });
  }, [state, savedQuoteId, baseUpdatedAt, clientRef, mode, isGenerated, openedFromArchive, editIntent]);

  // Only highlight customer fields left half-written once a Generate was
  // attempted — nothing in the Customer block is required, see
  // validateForGenerate.
  const custErrors = triedGenerate
    ? {
        pincode: validation.missing.includes("Pincode"),
        mobile: validation.missing.includes("Mobile"),
        gst: validation.missing.includes("Customer GST"),
        date: validation.missing.includes("Date"),
      }
    : undefined;

  // Ask the database for the next number for whichever company is selected.
  useEffect(() => {
    if (!signedIn || !supabaseConfigured || offline) return;
    let cancelled = false;
    dbNextQuoteNumber(state.company)
      .then((n) => {
        if (!cancelled) setQuoteNumberPlaceholder(n);
      })
      .catch(() => {
        /* offline — keep the local suggestion */
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, offline, state.company]);

  /**
   * Ask for the next free number again. The effect above only asks when the
   * company changes, so after a Generate the suggestion would still be the
   * number just used — and the next new quote would collide with it.
   */
  function refreshNextNumber(company = state.company) {
    if (!signedIn || !supabaseConfigured || offline) return;
    dbNextQuoteNumber(company)
      .then(setQuoteNumberPlaceholder)
      .catch(() => {
        /* offline — keep the current suggestion */
      });
  }

  /** A pincode whose City/State came with it from a picked customer — the
   * lookup below leaves those alone once (see autofillCustomer). */
  const keepCityStateFor = useRef<string | null>(null);

  // City/State from Pincode — a lookup, not something a rep should have to
  // type twice.
  //
  // No dedup ref needed: this depends only on the pincode string itself, and
  // React already skips re-running an effect whose dependency didn't change.
  // That alone gives the right behaviour throughout — it doesn't refire while
  // typing an incomplete code (isValidPincode gates the lookup), it doesn't
  // loop on its own SET_CUSTOMER_BULK dispatch (that dispatch never touches
  // `pincode`, so the dependency is unaffected), and — the case an earlier
  // draft of this effect got wrong with a "last looked up" ref — retyping the
  // very same pincode for a *different* quote after a Reset still triggers a
  // fresh lookup, because the value genuinely passed through "" in between.
  useEffect(() => {
    const pincode = state.customer.pincode.trim();
    const keep = keepCityStateFor.current;
    keepCityStateFor.current = null;
    if (!isValidPincode(pincode) || pincode === keep) return;
    let cancelled = false;
    lookupPincode(pincode).then((result) => {
      // Never blocks, never errors into the UI: a failed or offline lookup
      // just leaves City/State exactly as the rep left them.
      if (!cancelled && result) {
        dispatch({ type: "SET_CUSTOMER_BULK", patch: result });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [state.customer.pincode]);

  /**
   * Save the quote to Past quotes.
   *
   * With no archive configured (offline development) there's nothing to save
   * to, so it counts as done. A new quote carries its clientRef, so a retry
   * after a reply that never came back updates the same record.
   */
  const persistQuote = useCallback(
    async (quote: PersistedQuote): Promise<SaveOutcome> => {
      if (!supabaseConfigured || !signedIn) return "saved";
      setSaveState("saving");
      setSaveError("");
      for (let attempt = 0; ; attempt++) {
        try {
          const { id, updatedAt } = await saveQuote({
            id: savedQuoteId ?? undefined,
            createdBy: rep,
            expectedUpdatedAt: baseUpdatedAt,
            quote,
            clientRef: savedQuoteId ? null : clientRef,
          });
          setSavedQuoteId(id);
          setBaseUpdatedAt(updatedAt);
          setSaveState("saved");
          return "saved";
        } catch (err) {
          if (err instanceof QuoteConflictError) {
            // Nothing of the rep's is lost — their quote is still in state and on
            // screen. They choose what to do about the other version.
            setConflict({ by: err.createdBy, at: err.updatedAt });
            setSaveState("conflict");
            return "failed";
          }
          if (isUnreachable(err)) {
            // A quick failure is often a blip: once more before asking. A
            // timeout has already waited long enough.
            if (attempt === 0 && !(err instanceof TimeoutError)) {
              await new Promise((r) => setTimeout(r, 1500));
              continue;
            }
            setSaveState("idle");
            return "unreachable";
          }
          setSaveState("error");
          setSaveError(err instanceof Error ? err.message : String(err));
          return err instanceof QuoteNumberTakenError ? "taken" : "failed";
        }
      }
    },
    [signedIn, savedQuoteId, baseUpdatedAt, rep, clientRef]
  );

  /**
   * Anything missing? Show it on the editor, where it can be fixed — from any
   * other screen there'd be nothing to see.
   */
  function showMissingFields() {
    setTriedGenerate(true);
    if (mode !== "edit") setMode("edit");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Edit → Review: check the quote is complete, then show it as it will print. */
  async function goToReview() {
    if (!validation.ok) {
      showMissingFields();
      return;
    }
    if (checkingNumberRef.current) return;
    checkingNumberRef.current = true;
    try {
      // A number the rep changed is put to them now, before they look over the
      // printout, rather than after they have decided it is right.
      if (await numberNeedsConfirming("review")) return;
    } finally {
      checkingNumberRef.current = false;
    }
    openReview();
  }

  function openReview() {
    setMode("preview");
    window.scrollTo({ top: 0 });
  }

  /**
   * Review → Done: file the quote in Past quotes, then offer PDF/Print.
   *
   * Waits for the save. If it fails the rep stays on Review with the reason
   * and can press Generate again — a quote is never shown as done, or
   * offered for printing, while it's missing from Past quotes.
   */
  async function handleGenerate(
    opts: { offline?: boolean; forceAuto?: boolean; numberConfirmed?: boolean } = {}
  ) {
    if (generatingRef.current) return;
    if (!validation.ok) {
      showMissingFields();
      return;
    }
    generatingRef.current = true;
    setGenerating(true);
    setOfferOffline(false);
    try {
      if (offline || opts.offline) {
        await generateOffline();
        return;
      }
      // A number the rep chose on a quote nobody holds yet is checked before
      // anything is saved: is it the next one, and has it been used? Anything
      // out of the ordinary is put to them first (see NumberCheckModal).
      if (!opts.forceAuto && !opts.numberConfirmed && (await numberNeedsConfirming("generate"))) return;

      // A blank Quote No. takes the next free number, asked for fresh right
      // now: the suggestion on screen may be minutes old, and another rep may
      // have used it since. The number goes on the quote itself too, so the
      // printout carries the number Past quotes files it under.
      const auto = opts.forceAuto || !state.quoteNumber.trim();
      let number = opts.forceAuto ? "" : state.quoteNumber.trim();
      let quote = persistedQuote(state);
      let outcome: SaveOutcome = "failed";
      // Two reps pressing Generate at the same moment can both be offered the
      // same next number; the database takes one and refuses the other. When
      // the number was picked automatically, nobody chose it and nothing has
      // been printed, so the refused one simply takes the next.
      //
      // The number is only written into the quote once the save has worked.
      // Put there earlier, a failed Generate left it behind, and a later change
      // of company then kept a number that belonged to the first company.
      for (let attempt = 0; attempt < 3; attempt++) {
        if (auto) {
          number = quoteNumberPlaceholder;
          if (signedIn && supabaseConfigured) {
            try {
              number = await dbNextQuoteNumber(state.company);
            } catch (err) {
              if (isUnreachable(err)) {
                outcome = "unreachable";
                break;
              }
              // The server answered, but not with a number. Saving with the
              // suggestion on screen, which may be hours old, is how a stale
              // number got filed — so nothing is saved.
              setSaveState("error");
              setSaveError(
                "Couldn't get the next quote number from the server, so nothing was saved. " +
                  `Try again. (${err instanceof Error ? err.message : String(err)})`
              );
              outcome = "failed";
              break;
            }
          }
        }
        quote = { ...persistedQuote(state), quoteNumber: number };
        outcome = await persistQuote(quote);
        if (!(outcome === "taken" && auto)) break;
      }
      if (outcome === "unreachable") {
        // Nothing's printed yet and nothing was written to the quote, so the
        // number isn't final: the rep goes whichever way they choose next.
        setOfferOffline(true);
        return;
      }
      if (outcome === "taken" && !auto) {
        // A number the rep chose was taken in the moment between the check and
        // the save. Say so and offer the next free one.
        await showTakenNumber(number);
        return;
      }
      if (outcome !== "saved") return;
      if (number !== state.quoteNumber) dispatch({ type: "SET_QUOTE_NUMBER", value: number });
      setGeneratedSnapshot(quoteSnapshot(quote));
      setHistory(saveCustomer(state.customer)); // remember for repeat customers
      commitQuoteNumber(number); // keep the local fallback in step
      setTriedGenerate(false);
      // Whatever this was — new, an edit, a revision, a copy — it's now
      // simply a saved quote.
      setOpenedFromArchive(false);
      setEditIntent(null);
      refreshNextNumber();
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  }

  /**
   * Is the number on a new quote one the rep chose, and does it need their
   * say-so? Returns true (and opens the dialog) when Generate must stop here.
   *
   * Only for a quote nobody has been given yet: a saved quote's number is
   * final and never reaches this, and a revision's number is made by Revise.
   */
  async function numberNeedsConfirming(stage: "review" | "generate"): Promise<boolean> {
    const typed = state.quoteNumber.trim();
    if (!typed || savedQuoteId || !signedIn || !supabaseConfigured) return false;
    if (editIntent?.kind === "revise") return false;
    const parsed = parseQuoteNumber(typed);
    if (parsed && (parsed.offline || parsed.revised)) return false;

    let suggested = quoteNumberPlaceholder;
    try {
      suggested = await dbNextQuoteNumber(state.company);
      setQuoteNumberPlaceholder(suggested);
    } catch {
      // Can't ask: the normal save will say if the server is unreachable, and
      // the database refuses a duplicate either way.
      return false;
    }
    let sameSequence: string[] = [];
    if (parsed?.seq != null) {
      try {
        sameSequence = await numbersWithSequence(companyPrefixes(state.company), parsed.seq);
      } catch {
        sameSequence = [];
      }
    }
    const check = checkChosenNumber({
      company: state.company,
      typedNumber: typed,
      suggestedNumber: suggested,
      sameSequence,
    });
    if (check.kind === "ok" || check.kind === "auto") return false;
    // Said yes to this skip or gap at Review, and nothing has moved since:
    // don't ask the same question again.
    const ack = acknowledgedNumber.current;
    if (
      (check.kind === "skip" || check.kind === "gap") &&
      ack &&
      ack.typed === typed &&
      ack.suggested === check.suggested
    ) {
      return false;
    }
    setNumberCheck({ check, typed, company: state.company, stage });
    return true;
  }

  /** A chosen number was taken at the last moment: offer the next free one. */
  async function showTakenNumber(typed: string) {
    let suggested = quoteNumberPlaceholder;
    try {
      suggested = await dbNextQuoteNumber(state.company);
      setQuoteNumberPlaceholder(suggested);
    } catch {
      /* the suggestion on screen will do */
    }
    const seq = parseQuoteNumber(typed)?.seq ?? 0;
    setNumberCheck({
      check: { kind: "used", usedBy: typed, suggested, seq },
      typed,
      company: state.company,
      stage: "generate",
    });
  }

  /**
   * Does Generate give this quote a number from this computer's offline
   * series? Only a brand-new record: an edit keeps its number, and a
   * revision's number is its original's plus "REVISED".
   */
  const takesOfflineNumber =
    !savedQuoteId && !isRevision(state.quoteNumber) && !isOfflineSeries(state.quoteNumber);
  const device = offline || offerOffline ? loadDevice() : null;
  const offlineNumberPreview =
    device && takesOfflineNumber ? peekOfflineNumber(device, state.company, new Date()) : null;

  /**
   * Generate without the server: the quote is kept on this computer (the
   * outbox) and uploads by itself later. Its number is final from here on —
   * it's about to be printed — which is why a new quote takes one from this
   * computer's own series, which no other computer can ever issue.
   */
  async function generateOffline() {
    let number = state.quoteNumber.trim();
    if (takesOfflineNumber) {
      try {
        number = await claimOfflineNumber(state.company);
      } catch (err) {
        setSaveState("error");
        setSaveError(
          err instanceof NoDeviceCodeError
            ? err.message
            : "Couldn't record the next offline number on this computer (its storage may be full or blocked)."
        );
        return;
      }
    }
    const quote = { ...persistedQuote(state), quoteNumber: number };
    if (number !== state.quoteNumber) dispatch({ type: "SET_QUOTE_NUMBER", value: number });
    const existing = offlineState.outbox.find((i) => i.clientRef === clientRef);
    try {
      putOutboxItem({
        clientRef,
        kind: savedQuoteId ? "update" : "new",
        quoteId: savedQuoteId,
        expectedUpdatedAt: baseUpdatedAt,
        quote,
        createdBy: rep,
        // Generating it again keeps when it was first made.
        madeAt: existing?.madeAt ?? new Date().toISOString(),
        deviceCode: loadDevice()?.code ?? null,
        attention: null,
      });
    } catch (err) {
      setSaveState("error");
      setSaveError(err instanceof Error ? err.message : String(err));
      return;
    }
    setSaveError("");
    setConflict(null);
    setSaveState("queued");
    setGeneratedSnapshot(quoteSnapshot(quote));
    setHistory(saveCustomer(state.customer));
    setTriedGenerate(false);
    setOpenedFromArchive(false);
    setEditIntent(null);
  }

  /** Open a quote waiting on this computer — to reprint it, or change it. */
  function openOutboxItem(item: OutboxItem) {
    const action = { type: "RESTORE" as const, payload: item.quote };
    dispatch(action);
    setGeneratedSnapshot(quoteSnapshot(persistedQuote(quoteReducer(state, action))));
    setSavedQuoteId(item.quoteId);
    setBaseUpdatedAt(item.expectedUpdatedAt);
    setClientRef(item.clientRef);
    setConflict(null);
    setSaveState("queued");
    setSaveError("");
    setOfferOffline(false);
    setEditIntent(null);
    setTradingSummary(null);
    setOpenedFromArchive(false);
    setLineFilters(NO_LINE_FILTERS);
    setOutboxOpen(false);
    setMode("preview");
  }

  /** Taken off this computer. If it's the quote on screen, it's no longer stored anywhere. */
  function discardOutboxItem(item: OutboxItem) {
    removeOutboxItem(item.clientRef);
    if (item.clientRef === clientRef && saveState === "queued") {
      setSaveState("idle");
      setGeneratedSnapshot(null);
    }
  }

  /**
   * The quote on screen becomes a different record: forget which one it was.
   * Everywhere savedQuoteId goes back to null goes through here, so a new
   * record can never inherit the previous one's clientRef — which would make
   * saving it overwrite the previous quote.
   */
  function freshIdentity() {
    setSavedQuoteId(null);
    setBaseUpdatedAt(null);
    setClientRef(newClientRef());
    setOfferOffline(false);
  }

  /**
   * Re-issue the archived quote currently on screen.
   *
   * Nothing is written here — this only re-labels the quote and detaches it, so
   * a rep who presses Revise and changes their mind has still altered nothing in
   * the archive. The new record appears when they press Generate.
   */
  async function startRevision() {
    // Every revision is a new record with a number of its own, so find the
    // revisions this quote already has. If the archive can't be reached, the
    // next number after this one is used — the save still refuses a duplicate.
    let taken: string[] = [];
    try {
      taken = await quoteNumbersStartingWith(revisionBase(state.quoteNumber));
    } catch {
      taken = [];
    }
    const rev = reviseQuote(state.quoteNumber, todayDDMMYYYY(), taken);
    dispatch({ type: "SET_QUOTE_NUMBER", value: rev.quoteNumber });
    dispatch({ type: "SET_CUSTOMER", field: "date", value: rev.date });
    // Re-issued today, so on today's letterhead. Every figure stays exactly as
    // issued unless the rep changes that line. Edit (below) keeps the stored
    // letterhead: it's a correction of the same document.
    dispatch({ type: "SET_LETTERHEAD", letterhead: null });
    dispatch({ type: "RELABEL_UNITS" });
    if (state.docType === null) dispatch({ type: "SET_DOC_TYPE", docType: "quotation" });

    // Forget which record this came from, so Generate inserts a fresh one and
    // the quote it was revised from stays exactly as it was issued.
    freshIdentity();

    setConflict(null);
    setSaveState("idle");
    setSaveError("");
    setOpenedFromArchive(false);
    setEditIntent({ kind: "revise" });
    setMode("edit");
  }

  /**
   * Change an archived quote and save it back over itself — same number, same
   * date. For correcting a quote, as opposed to re-issuing it on a later day
   * (Revise).
   */
  function startEditing() {
    // An old quote has no type; once it's being edited it is a quotation, which
    // also makes it differ from the version on file, so it has to be
    // generated again rather than slipping through to Done unsaved.
    if (state.docType === null) dispatch({ type: "SET_DOC_TYPE", docType: "quotation" });
    setOpenedFromArchive(false);
    setEditIntent({ kind: "edit", quoteNumber: state.quoteNumber });
    setMode("edit");
  }

  /**
   * Start a new quote from a copy of another — e.g. the same items for a
   * different customer. It gets its own number (blank, so the next free one
   * for the company is used unless the rep types another) and today's date,
   * and Generate files it as a new record; the original is never touched.
   */
  function startDuplicate(quote: PersistedQuote) {
    dispatch({
      type: "RESTORE",
      payload: {
        ...quote,
        quoteNumber: "",
        customer: { ...quote.customer, date: todayDDMMYYYY() },
        // A new quote, so today's letterhead. Figures are copied exactly as
        // they were; only lines the rep changes get new ones.
        letterhead: null,
      },
    });
    dispatch({ type: "RELABEL_UNITS" });
    if (quote.docType == null) dispatch({ type: "SET_DOC_TYPE", docType: "quotation" });
    freshIdentity();
    setConflict(null);
    setSaveState("idle");
    setSaveError("");
    setTriedGenerate(false);
    setOpenedFromArchive(false);
    setGeneratedSnapshot(null);
    setTradingSummary(null);
    setEditIntent({ kind: "duplicate", from: quote.quoteNumber });
    refreshNextNumber(quote.company);
    setMode("edit");
    // A filter left over from the previous quote (e.g. "PVC Fitting") would
    // otherwise silently narrow the duplicate's table before the rep has even
    // seen everything that copied over.
    setLineFilters(NO_LINE_FILTERS);
  }

  /**
   * Open a saved quote to look at. That's all Open does — no questions asked.
   * What happens to it next (Edit, Revise, Duplicate) is decided on the
   * opened quote, and each of those saves it in its own way.
   */
  async function openSavedQuote(id: string) {
    setOpening(id);
    setOpenError("");
    try {
      const { quote, updatedAt } = await loadQuote(id);
      const action = { type: "RESTORE" as const, payload: quote };
      dispatch(action);
      // As opened, it's exactly what was issued — so it can be printed as-is.
      setGeneratedSnapshot(quoteSnapshot(persistedQuote(quoteReducer(state, action))));
      setSavedQuoteId(id);
      setBaseUpdatedAt(updatedAt);
      setClientRef(newClientRef());
      setOfferOffline(false);
      setConflict(null);
      setSaveState("idle");
      setEditIntent(null);
      setTradingSummary(null);
      // Unlocks Revise in the preview toolbar below.
      setOpenedFromArchive(true);
      // Same reasoning as startDuplicate: this quote's lines have nothing to
      // do with whatever was filtered a moment ago.
      setLineFilters(NO_LINE_FILTERS);
      // Opening a past quote is for looking it over, not editing it — land on
      // the printable preview and let the rep press through to the editor
      // ("← Back to editor" in the preview toolbar) if they actually need to
      // change something. Only on success: a failed open used to still switch
      // screens, leaving the rep looking at the *previous* quote as if it had
      // loaded.
      setMode("preview");
    } catch (err) {
      // Deliberately not saveError — that drives the editor's "this quote isn't
      // saved to the archive" banner, which would be a lie about a read failure.
      setOpenError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpening(null);
    }
  }

  /**
   * "+ New quote": a blank quote, ready to go. Keeps the company — reps
   * usually quote for the same one several times in a row — and the rep.
   */
  function startNewQuote() {
    const company = state.company;
    const docType = state.docType ?? "quotation";
    const forCustomer = newQuoteCustomer.current;
    newQuoteCustomer.current = null;
    resetQuote();
    if (company !== "PPF") dispatch({ type: "SET_COMPANY", company });
    // Like the company: a rep making several proforma invoices in a row
    // shouldn't have to pick it again each time.
    if (docType !== "quotation") dispatch({ type: "SET_DOC_TYPE", docType });
    if (forCustomer) autofillCustomer(forCustomer);
    refreshNextNumber(company);
    setConflict(null);
    setConfirmNewQuote(false);
    setMode("edit");
    window.scrollTo({ top: 0 });
    window.setTimeout(() => document.getElementById("customer-name")?.focus(), 0);
  }

  /**
   * The customer "New quote" on the Customers screen fills in. Held here
   * rather than applied straight away, so it survives the "Start a new
   * quote?" confirm when there's unsaved work in the editor.
   */
  const newQuoteCustomer = useRef<SavedCustomer | null>(null);

  /** Straight away if nothing would be lost; otherwise ask first. */
  function requestNewQuote(forCustomer: SavedCustomer | null = null) {
    // Only the Customer card's fields — email and notes stay on the record.
    newQuoteCustomer.current = forCustomer && customerFields(forCustomer);
    if (newQuoteNeedsConfirm({ untouched: isUntouched(), isGenerated, saveState })) {
      setConfirmNewQuote(true);
    } else {
      startNewQuote();
    }
  }

  /**
   * Nothing entered yet. Compared against a blank quote for the same company
   * and signatory — both are filled in without the rep doing anything, so
   * they don't count as work.
   */
  function isUntouched(): boolean {
    if (savedQuoteId) return false;
    const blank = {
      ...quoteReducer(makeInitialState(state.config), { type: "SET_COMPANY", company: state.company }),
      signatory: state.signatory,
    };
    return !draftHasContent(
      { v: 2, quote: persistedQuote(state), savedQuoteId: null, baseUpdatedAt: null },
      persistedQuote(blank)
    );
  }

  function resetQuote() {
    clearDraft();
    dispatch({ type: "RESET" });
    setTriedGenerate(false);
    // A fresh quote must not overwrite the one just saved.
    freshIdentity();
    setSaveState("idle");
    setSaveError("");
    setOpenedFromArchive(false);
    setEditIntent(null);
    setGeneratedSnapshot(null);
    setTradingSummary(null);
    setLineFilters(NO_LINE_FILTERS);
  }

  /**
   * Contact details that arrive some way other than typing — a saved customer,
   * an AI-read enquiry — get the same tidying typing would have given them
   * ("+91 98765 43210" → "9876543210"). Anything that still isn't valid after
   * that is kept as it is and flagged at Generate, rather than silently dropped.
   */
  function tidyContact<T extends Partial<Customer>>(patch: T): T {
    const out = { ...patch };
    if (out.mobile !== undefined) out.mobile = cleanMobile(out.mobile);
    if (out.pincode !== undefined) out.pincode = cleanPincode(out.pincode);
    if (out.gst !== undefined) out.gst = cleanGst(out.gst);
    return out;
  }

  function autofillCustomer(record: SavedCustomer) {
    const patch = tidyContact(record);
    // A picked customer's city and state are what's on file for them — and the
    // customer database tells two same-named customers apart by city — so the
    // pincode lookup mustn't replace them with India Post's district name.
    if (patch.pincode && patch.city.trim() && patch.state.trim()) {
      keepCityStateFor.current = patch.pincode;
    }
    dispatch({ type: "SET_CUSTOMER_BULK", patch });
  }

  // Drop a parsed enquiry into the quote, then hand over to the normal editor so
  // the rep can adjust anything before generating.
  function applyEnquiry(outcome: EnquiryOutcome) {
    if (outcome.company) dispatch({ type: "SET_COMPANY", company: outcome.company });
    if (Object.keys(outcome.customer).length > 0) {
      dispatch({ type: "SET_CUSTOMER_BULK", patch: tidyContact(outcome.customer) });
    }
    for (const { row, unit, qty } of outcome.lines) {
      dispatch({ type: "ADD_LINE", row, unit, qty });
    }
    for (const patch of outcome.customLines) {
      dispatch({ type: "ADD_CUSTOM_LINE", patch });
    }
    setMode("edit");
  }

  // Drop every line from an imported trading list into the quote — no
  // per-line review, see TradingDataPanel's header comment for why.
  function applyTrading(outcome: TradingOutcome) {
    for (const line of outcome.lines) {
      dispatch({
        type: "ADD_TRADING_LINE",
        description: line.description,
        qty: line.qty,
        unit: line.unit,
        listPrice: line.listPrice,
        markupPct: line.markupPct,
      });
    }
    setTradingSummary(outcome);
    setMode("edit");
  }

  // Intercept "Add line" to warn if the exact same catalogue line already exists.
  function requestAddLine(row: PriceRow, unit: LineItem["unit"], qty: number) {
    const desc = defaultDescription(row);
    const dup = state.lines.some(
      (l) =>
        !l.isCustom &&
        l.category === row.category &&
        l.description === desc &&
        l.unit === unit
    );
    if (dup) {
      setPendingLine({ row, unit, qty });
    } else {
      dispatch({ type: "ADD_LINE", row, unit, qty });
    }
  }

  const resolvedTerms: ResolvedTerms = {
    gst: state.terms.gst,
    freight: resolvedFreight(state.terms),
    insurance: state.terms.insurance,
    payment: resolvedPayment(state.terms),
    delivery: state.terms.delivery,
    inspection: state.terms.inspection,
    unload: state.terms.unload,
    validity: state.terms.validity,
  };
  const signatoryName = resolvedSignatory(state.signatory);

  /**
   * Keep this quote as a brand new one, leaving the other rep's version alone.
   * The number has to be released too — reusing it would hit quotes_number_unique.
   */
  async function saveAsSeparateQuote() {
    setConflict(null);
    freshIdentity();
    let fresh = quoteNumberPlaceholder;
    try {
      fresh = await dbNextQuoteNumber(state.company);
      setQuoteNumberPlaceholder(fresh);
    } catch {
      /* offline — the existing suggestion still applies */
    }
    // The quote carries the number it was filed under, so its printout does too.
    dispatch({ type: "SET_QUOTE_NUMBER", value: fresh });
    const ref = newClientRef();
    setClientRef(ref);
    if (await persistQuoteAsNew(fresh, ref)) {
      setGeneratedSnapshot(quoteSnapshot({ ...persistedQuote(state), quoteNumber: fresh }));
      setOpenedFromArchive(false);
      setEditIntent(null);
      refreshNextNumber();
    }
  }

  /**
   * Insert, explicitly. Can't go through persistQuote: its savedQuoteId /
   * baseUpdatedAt come from a closure that hasn't seen the resets above yet.
   */
  async function persistQuoteAsNew(quoteNumber: string, ref: string): Promise<boolean> {
    setSaveState("saving");
    setSaveError("");
    try {
      const { id, updatedAt } = await saveQuote({
        createdBy: rep,
        quote: { ...persistedQuote(state), quoteNumber },
        clientRef: ref,
      });
      setSavedQuoteId(id);
      setBaseUpdatedAt(updatedAt);
      setSaveState("saved");
      return true;
    } catch (err) {
      setSaveState("error");
      setSaveError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  /**
   * Banner for a failed openSavedQuote — shown wherever it can be triggered
   * from, not just the Past quotes list. It's also reachable from the
   * Conflict banner's "Discard mine and load theirs" (fired while still in
   * the editor), and a failure there used to leave the confirm dialog closing
   * with nothing else on screen — no error, no quote, nothing to act on.
   */
  function OpenErrorBanner() {
    if (!openError) return null;
    return (
      <div className="banner error no-print" style={{ marginTop: 12 }}>
        <strong>Couldn't open that quote:</strong> {openError} — it's still in the
        archive, nothing has been lost. Try again in a moment.
      </div>
    );
  }

  /** Banner shown when another rep saved this quote while it was open. */
  function ConflictBanner() {
    if (!conflict) return null;
    const when = conflict.at
      ? new Date(conflict.at).toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "just now";
    return (
      <div className="banner warn no-print" style={{ marginTop: 12 }}>
        <strong>This quote was changed by someone else.</strong>{" "}
        {conflict.by || "Another rep"} saved changes at {when} while you had it open, so
        we haven't overwritten them. <strong>Your work is still on screen</strong> —
        nothing has been lost, and you can still print it.
        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="primary btn-sm" onClick={() => void saveAsSeparateQuote()}>
            Save as a separate quote
          </button>
          <button className="ghost btn-sm" onClick={() => setConfirmDiscardMine(true)}>
            Discard mine and load theirs
          </button>
          <button className="ghost btn-sm" onClick={() => setConflict(null)}>
            Keep editing
          </button>
        </div>
      </div>
    );
  }

  /** The quote as the draft stores it — used to ask "is there work in progress?". */
  function currentDraft() {
    return {
      v: 2 as const,
      savedQuoteId,
      baseUpdatedAt,
      quote: persistedQuote(state),
    };
  }

  // Still resolving whether there's a session — render nothing rather than
  // flashing the login screen at someone who is already signed in.
  if (signedIn === null) {
    return <div className="login-stage" />;
  }

  if (!signedIn) {
    return (
      <LoginScreen
        config={state.config}
        initialRep={rep}
        notice={signOutNotice}
        onSignedInOffline={(name, email, password) => {
          setRep(name);
          offlineState.signInOffline(email, password);
          setSignOutNotice(null);
        }}
        onSignedIn={(name) => {
          setRep(name);
          setHasSession(true);
          // A notice from signing out shouldn't reappear next time this
          // screen is reached some other way (e.g. a session expiring).
          setSignOutNotice(null);
        }}
      />
    );
  }

  // Shared by every screen's header, and mounted once at the end of each branch.
  const accountProps = supabaseConfigured
    ? {
        rep,
        signingOut: signOutBusy,
        onSwitchRep: () => setRepPickerOpen(true),
        onCustomers: () => setMode("customers"),
        onSignOut: () => {
          if (
            offlineState.outbox.length > 0 ||
            draftHasContent(currentDraft(), makeInitialState(state.config))
          ) {
            setConfirmSignOut(true);
          } else {
            void doSignOut();
          }
        },
      }
    : undefined;

  /**
   * "Please complete: …", with Signatory made actionable.
   *
   * The editor has no signatory control — it comes from the rep name chosen at
   * login — so a rep whose name is missing or stale would otherwise be told to
   * complete a field that exists nowhere in the UI. This is their way out.
   */
  function fieldProblem(key: string): string | null {
    const c = state.customer;
    switch (key) {
      case "Pincode":
        return pincodeProblem(c.pincode);
      case "Mobile":
        return mobileProblem(c.mobile);
      case "Customer GST":
        return gstProblem(c.gst);
      case "Date":
        return dateProblem(c.date);
      default:
        return null;
    }
  }

  function NewQuoteButton() {
    return (
      <button className="ghost btn-sm" onClick={() => requestNewQuote()}>
        + New<span className="btn-long"> quote</span>
      </button>
    );
  }

  function ValidationBanner() {
    const needsSignatory = validation.missing.includes("Signatory");
    const others = validation.missing
      .filter((m) => m !== "Signatory")
      // A malformed field says exactly what's wrong with it — the same sentence
      // shown under the box itself.
      .map((m) => fieldProblem(m) ?? MISSING_TEXT[m] ?? `${m} is missing`);
    return (
      <div className="banner error no-print" style={{ marginTop: 12 }}>
        <strong>Can't review yet:</strong> {others.join(" · ")}
        {needsSignatory && (
          <>
            {others.length > 0 && " · "}
            No signatory —{" "}
            <button className="link-btn" onClick={() => setRepPickerOpen(true)}>
              choose who's signing
            </button>
          </>
        )}
      </div>
    );
  }

  // --- the number and company of a quote that has been given a number --------
  //
  // Once a quote is generated (saved, or queued offline) or is a revision, its
  // number and company are final: the customer may hold the printout. The
  // editor shows the number as plain text, and a change of company is offered
  // as a copy under the other company instead (see CompanyCopyModal).
  const intentKind = editIntent?.kind ?? null;
  const identityFinal = identityIsFinal({
    savedQuoteId,
    queued: saveState === "queued",
    intent: intentKind,
  });
  const companyLabel = (c: CompanyKey) => COMPANY_OPTIONS.find((o) => o.key === c)?.label ?? c;

  /** The Company drop-down: free on a new quote, a question once the number is final. */
  function requestCompanyChange(company: CompanyKey) {
    if (company === state.company) return;
    if (identityFinal) {
      setCompanyPrompt(company);
      return;
    }
    dispatch({ type: "SET_COMPANY", company });
  }

  /**
   * "Make a copy under …": the quote as it is on screen, changes included,
   * becomes a new quote under the other company. The original is never
   * touched, so nothing already issued changes.
   */
  function makeCopyUnder(to: CompanyKey) {
    const quote = { ...persistedQuote(state), company: to };
    setCompanyPrompt(null);
    startDuplicate(quote);
    // Brings in the new company's terms.
    dispatch({ type: "SET_COMPANY", company: to });
  }

  const modals = (
    <>
      <OfflineBar
        offline={offline}
        notice={offlineState.notice}
        outbox={offlineState.outbox}
        pricesFrom={offline && load.source === "cache" ? load.cachedAt : undefined}
        onOpenOutbox={() => setOutboxOpen(true)}
        onSignInAgain={() => void doSignOut()}
      />
      {numberCheck && (
        <NumberCheckModal
          check={numberCheck.check}
          typed={numberCheck.typed}
          companyLabel={companyLabel(numberCheck.company)}
          busy={generating}
          onUseSuggested={() => {
            const { stage } = numberCheck;
            setNumberCheck(null);
            dispatch({ type: "SET_QUOTE_NUMBER", value: "" });
            if (stage === "review") openReview();
            else void handleGenerate({ forceAuto: true });
          }}
          onKeep={() => {
            const { stage, typed, check } = numberCheck;
            setNumberCheck(null);
            if (stage === "review") {
              if ("suggested" in check) acknowledgedNumber.current = { typed, suggested: check.suggested };
              openReview();
            } else {
              void handleGenerate({ numberConfirmed: true });
            }
          }}
          onChange={() => {
            setNumberCheck(null);
            setMode("edit");
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {companyPrompt && (
        <CompanyCopyModal
          number={state.quoteNumber}
          fromLabel={companyLabel(state.company)}
          toLabel={companyLabel(companyPrompt)}
          reason={companyLockedReason(intentKind)}
          onCopy={() => makeCopyUnder(companyPrompt)}
          onKeep={() => setCompanyPrompt(null)}
        />
      )}
      {outboxOpen && (
        <OutboxModal
          items={offlineState.outbox}
          offline={offline}
          onOpen={openOutboxItem}
          onDiscard={discardOutboxItem}
          onKeepMine={(item) => {
            try {
              putOutboxItem({ ...item, expectedUpdatedAt: null, attention: null });
            } catch {
              /* storage full: it stays as it was, still flagged */
            }
          }}
          onRetry={(item) => markOutboxAttention(item.clientRef, null)}
          onClose={() => setOutboxOpen(false)}
        />
      )}
      {(repPickerOpen || mustPickRep) && (
        <RepPicker
          signatories={state.config.signatories}
          currentRep={rep}
          forced={mustPickRep}
          onSave={changeRep}
          onCancel={mustPickRep ? undefined : () => setRepPickerOpen(false)}
        />
      )}
      {confirmSignOut && (
        <ConfirmModal
          title="Sign out?"
          message={
            offlineState.outbox.length > 0
              ? `${offlineState.outbox.length} quote${offlineState.outbox.length === 1 ? " is" : "s are"} still waiting to upload. ` +
                "They stay on this computer and upload the next time anyone signs in here."
              : "You have a quote in progress. It stays on this computer and will be here when you sign back in."
          }
          confirmLabel="Sign out"
          cancelLabel="Stay signed in"
          busy={signOutBusy}
          busyLabel="Signing out…"
          onConfirm={() => void doSignOut()}
          onCancel={() => setConfirmSignOut(false)}
        />
      )}
      {confirmNewQuote && (
        <ConfirmModal
          title="Start a new quote?"
          message={
            savedQuoteId
              ? "Your changes to this quote haven't been generated, so they aren't in Past quotes. Starting a new quote discards them — the saved version stays as it is."
              : "This quote hasn't been generated, so it isn't in Past quotes. Starting a new quote discards it."
          }
          confirmLabel="Discard and start new"
          cancelLabel="Keep working on this one"
          onConfirm={startNewQuote}
          onCancel={() => {
            newQuoteCustomer.current = null;
            setConfirmNewQuote(false);
          }}
        />
      )}
      {confirmDiscardMine && (
        <ConfirmModal
          title="Discard your changes?"
          message="Your version of this quote will be replaced by the one in the archive. This can't be undone."
          confirmLabel="Discard mine"
          cancelLabel="Keep mine"
          onConfirm={() => {
            setConfirmDiscardMine(false);
            setConflict(null);
            if (savedQuoteId) void openSavedQuote(savedQuoteId);
          }}
          onCancel={() => setConfirmDiscardMine(false)}
        />
      )}
    </>
  );

  if (mode === "quotes") {
    return (
      <div>
        {modals}
        <AppHeader account={accountProps}>
          <button className="ghost btn-sm" onClick={() => setMode("edit")}>
            ← Back to editor
          </button>
          <NewQuoteButton />
        </AppHeader>
        <div className="page-stage">
          <OpenErrorBanner />
          {offline ? (
            <div className="card offline-notice">
              <h3 style={{ marginTop: 0 }}>Past quotes needs the server</h3>
              <p>
                The server can't be reached right now, so Past quotes can't be shown. Quotes made on
                this computer meanwhile are kept here and appear in Past quotes by themselves once
                it's back.
              </p>
              <div className="btn-row">
                <button className="primary btn-sm" onClick={() => setOutboxOpen(true)}>
                  ⏳ Quotes on this computer ({offlineState.outbox.length})
                </button>
                <button className="ghost btn-sm" onClick={() => void offlineState.retryNow()}>
                  Check again
                </button>
              </div>
            </div>
          ) : (
            <QuotesList
              onOpen={(id) => void openSavedQuote(id)}
              openingId={opening}
              signatories={state.config.signatories}
              currentRep={rep}
              reloadKey={archiveVersion}
            />
          )}
        </div>
      </div>
    );
  }

  if (mode === "customers") {
    return (
      <div>
        {modals}
        <AppHeader account={accountProps}>
          <button className="ghost btn-sm" onClick={() => setMode("edit")}>
            ← Back to editor
          </button>
          <button className="ghost btn-sm" onClick={() => setMode("quotes")}>
            <span className="btn-ico" aria-hidden="true">📁</span> Past quotes
          </button>
          <NewQuoteButton />
        </AppHeader>
        <div className="page-stage page-stage-wide">
          {offline ? (
            <div className="card offline-notice">
              <h3 style={{ marginTop: 0 }}>Customers needs the server</h3>
              <p>
                The customer list can't be changed while the server can't be reached. Customer Name
                suggestions in the editor still work from the copy saved on this computer.
              </p>
              <button className="ghost btn-sm" onClick={() => void offlineState.retryNow()}>
                Check again
              </button>
            </div>
          ) : (
          <CustomersList
            customers={directory.all}
            status={directory.status}
            rep={rep}
            onRefresh={directory.refresh}
            onUpsert={directory.upsertLocal}
            onNewQuote={(c) => requestNewQuote(c)}
          />
          )}
        </div>
      </div>
    );
  }

  if (mode === "preview") {
    // Three screens share the printed quote:
    //   saved quote — opened from Past quotes, read-only, with Edit/Revise/Duplicate;
    //   Review      — exactly what will print, and the only place Generate is;
    //   Done        — generated and in Past quotes: PDF, Print, New quote.
    const screen = openedFromArchive ? "saved" : isGenerated ? "done" : "review";
    const shownNumber =
      screen !== "review"
        ? state.quoteNumber
        : (offline || offerOffline) && takesOfflineNumber
          ? offlineNumberPreview ?? state.quoteNumber
          : state.quoteNumber || quoteNumberPlaceholder;
    return (
      <div>
        {/* Missing on this branch until now: the only screen in the app with no
            way to reach Sign out (or the forced rep-picker, if it comes due
            while a rep happens to be sitting on this screen). */}
        {modals}
        {/* Three regions, not a row with spacers: the left and right groups are
            different widths, and spacers around the title put it off-centre from
            the quotation below it. */}
        <div className="preview-toolbar no-print">
          <div className="tb-side">
            {screen === "saved" && (
              <>
                {/* Looking over a quote from Past quotes. Everything you might do
                    with an existing quote is here, and nothing else. */}
                <button className="tb-btn" onClick={() => setMode("quotes")}>
                  ← Past quotes
                </button>
                <button className="tb-btn" onClick={startEditing}>
                  ✏️ Edit
                </button>
                <button className="tb-btn" onClick={startRevision}>
                  Revise (dated today)
                </button>
                <button className="tb-btn" onClick={() => startDuplicate(persistedQuote(state))}>
                  ⧉ Duplicate
                </button>
              </>
            )}
            {screen === "review" && (
              <button className="tb-btn" onClick={() => setMode("edit")} disabled={generating}>
                ← Back to edit
              </button>
            )}
            {screen === "done" && (
              <button className="tb-btn" onClick={startEditing}>
                ✏️ Edit this quote
              </button>
            )}
          </div>
          <div className="tb-title">
            {screen === "saved" ? (
              <strong>Saved quote</strong>
            ) : (
              <StepIndicator current={screen} dark />
            )}
          </div>
          <div className="tb-side tb-right">
            {screen === "review" ? (
              <button
                className="tb-pdf"
                onClick={() => void handleGenerate()}
                disabled={generating}
              >
                {generating ? "Generating…" : "Generate quotation"}
              </button>
            ) : isGenerated ? (
              <>
                <button className="tb-pdf" onClick={() => window.print()}>
                  Save as PDF
                </button>
                <button
                  className="tb-icon"
                  title="Print"
                  aria-label="Print"
                  onClick={() => window.print()}
                >
                  🖨
                </button>
              </>
            ) : (
              // A saved quote that no longer matches what was stored — only if
              // switching rep re-signed it. Printing it would send out
              // something Past quotes doesn't have.
              <span className="tb-hint">Changed since it was saved — use Edit</span>
            )}
            {screen !== "review" && (
              <button className="tb-btn tb-new" onClick={() => requestNewQuote()}>
                + New quote
              </button>
            )}
            {accountProps && (
              <AccountMenu
                rep={accountProps.rep}
                onSwitchRep={accountProps.onSwitchRep}
                onSignOut={accountProps.onSignOut}
                signingOut={accountProps.signingOut}
                onCustomers={accountProps.onCustomers}
              />
            )}
          </div>
        </div>

        <div className="preview-notes no-print">
          {screen === "review" && saveState === "error" && (
            <div className="banner error">
              <strong>Not saved — nothing has been generated yet.</strong> {saveError}{" "}
              <div className="btn-row" style={{ marginTop: 8 }}>
                <button className="primary btn-sm" onClick={() => void handleGenerate()} disabled={generating}>
                  Try again
                </button>
                <button className="ghost btn-sm" onClick={() => setMode("edit")} disabled={generating}>
                  ← Back to edit
                </button>
              </div>
            </div>
          )}
          {screen === "review" && offerOffline && (
            <div className="banner warn">
              <strong>Can't reach the server right now — nothing has been saved or printed yet.</strong>
              <div className="btn-row" style={{ marginTop: 8 }}>
                <button className="ghost btn-sm" onClick={() => void handleGenerate()} disabled={generating}>
                  Try again
                </button>
                <button
                  className="primary btn-sm"
                  onClick={() => {
                    offlineState.goOffline();
                    void handleGenerate({ offline: true });
                  }}
                  disabled={generating || (takesOfflineNumber && !device)}
                >
                  Save on this computer
                  {takesOfflineNumber
                    ? offlineNumberPreview
                      ? ` — number will be ${offlineNumberPreview}`
                      : ""
                    : ` — as ${state.quoteNumber}`}
                </button>
              </div>
              <div className="banner-detail" style={{ fontFamily: "inherit" }}>
                {takesOfflineNumber && !device
                  ? "This computer can't save offline yet — it gets set up automatically the next time it's signed in while the server is reachable."
                  : "It uploads to Past quotes by itself when the server is back. The number is final and can't clash with anyone else's."}
              </div>
            </div>
          )}
          {screen === "review" && <ConflictBanner />}
          {screen === "done" && saveState === "queued" && (
            <div className="banner ok">
              <strong>✓ {state.quoteNumber} is saved on this computer.</strong> It uploads to Past
              quotes by itself when the server is back. Save it as a PDF to send, or start a new quote.
            </div>
          )}
          {screen === "done" && saveState !== "queued" && (
            <div className="banner ok">
              <strong>
                ✓ {state.quoteNumber || "This quote"}{" "}
                {supabaseConfigured ? "is saved to Past quotes." : "is generated."}
              </strong>{" "}
              Save it as a PDF to send, or start a new quote.
              {!supabaseConfigured && " (No archive connected — it isn't in Past quotes.)"}
            </div>
          )}
        </div>

        <div className="preview-stage">
          <QuotationPrint
            letterhead={state.letterhead ?? COMPANIES[state.company]}
            legacyLayout={isLegacyLayout(state.letterhead)}
            customer={state.customer}
            lines={state.lines}
            totals={totals}
            terms={resolvedTerms}
            signatoryName={signatoryName}
            quoteNumber={shownNumber}
            // An old quote opened from Past quotes prints as it was issued;
            // anything being made or edited is one or the other.
            docType={screen === "saved" ? state.docType : (state.docType ?? "quotation")}
            notes={state.notes}
            // Last-minute fixes to a line (description, qty, a custom line's
            // unit) on Review only — never on a quote already generated or
            // opened from Past quotes, and not while it's being saved.
            onUpdateLine={
              screen === "review" && saveState !== "saving"
                ? (id, patch) => dispatch({ type: "UPDATE_LINE", id, patch })
                : undefined
            }
          />
        </div>
      </div>
    );
  }

  const pendingDesc = pendingLine ? defaultDescription(pendingLine.row) : "";

  if (mode === "enquiry") {
    return (
      <div>
        {modals}
        <AppHeader account={accountProps}>
          <button className="ghost btn-sm" onClick={() => setMode("edit")}>
            ← Back to editor
          </button>
        </AppHeader>

        <div className="page-stage">
          <EnquiryPanel
            prices={prices}
            onApply={applyEnquiry}
            onCancel={() => setMode("edit")}
          />
        </div>
      </div>
    );
  }

  if (mode === "trading") {
    return (
      <div>
        {modals}
        <AppHeader account={accountProps}>
          <button className="ghost btn-sm" onClick={() => setMode("edit")}>
            ← Back to editor
          </button>
        </AppHeader>

        <div className="page-stage">
          <TradingDataPanel onApply={applyTrading} onCancel={() => setMode("edit")} />
        </div>
      </div>
    );
  }

  return (
    <div>
      {modals}
      <AppHeader
        account={accountProps}
        lead={<StepIndicator current="edit" />}
        trailing={
          editorPanel.isDesktop ? (
            <EditorPanelToggle panel={editorPanel} grandTotal={rupees(totals.grandTotal)} />
          ) : undefined
        }
        title={<DocTypeSelect value={state.docType ?? "quotation"} onChange={(docType) => dispatch({ type: "SET_DOC_TYPE", docType })} />}
      >
        {saveState === "error" && <span className="save-chip failed">Not saved</span>}
        {saveState === "conflict" && (
          <span className="save-chip failed">Not saved — changed elsewhere</span>
        )}
        {saveState === "queued" && isGenerated && (
          <span className="save-chip queued">⏳ Saved on this computer</span>
        )}
        {saveState !== "error" && saveState !== "conflict" && saveState !== "queued" && savedQuoteId && (
          // Honest about an edited saved quote: it's only saved once generated again.
          <span className={"save-chip" + (isGenerated ? " saved" : "")}>
            {isGenerated ? "✓ Saved" : "Changes not saved yet"}
          </span>
        )}
        {supabaseConfigured && (
          <button className="ghost btn-sm" onClick={() => setMode("quotes")}>
            <span className="btn-ico" aria-hidden="true">📁</span> Past quotes
          </button>
        )}
        <HeaderMenu
          hint="Add items from a customer enquiry or a supplier's price list"
          label={
            <>
              <span className="btn-ico" aria-hidden="true">✨</span> Import
            </>
          }
          items={[
            {
              label: "✨ From enquiry",
              description: "For a customer's enquiry. Item prices are picked from our catalogue.",
              onSelect: () => setMode("enquiry"),
            },
            {
              label: "📥 Trading data",
              description: "For a supplier's price list. It prints exactly as uploaded.",
              onSelect: () => setMode("trading"),
            },
          ]}
        />
        <NewQuoteButton />
        <button className="primary btn-sm" onClick={goToReview}>
          Review<span className="btn-long"> quote</span> →
        </button>
      </AppHeader>

      {triedGenerate && !validation.ok && <ValidationBanner />}

      <ConflictBanner />
      <OpenErrorBanner />

      {editIntent?.kind === "edit" && (
        <div className="banner info no-print" style={{ marginTop: 12 }}>
          <strong>Editing {editIntent.quoteNumber || "a saved quote"}.</strong> When you generate
          it, your changes are saved to this same quote, with the same number and company. To
          issue it under another company, change the Company and make a copy. To re-issue it
          dated today, use Revise from the saved quote.
        </div>
      )}
      {editIntent?.kind === "revise" && (
        <div className="banner info no-print" style={{ marginTop: 12 }}>
          <strong>Revising — filed as {state.quoteNumber}.</strong> Dated today. Generating
          saves this as a new quote; every earlier version stays exactly as it was issued. The
          customer&apos;s copy reads {printedQuoteNumber(state.quoteNumber)}.
        </div>
      )}
      {editIntent?.kind === "duplicate" && (
        <div className="banner info no-print" style={{ marginTop: 12 }}>
          <strong>Copy of {editIntent.from || "a saved quote"}.</strong> This is a new quote,
          dated today, with the next Quote No. (you can type a different one). Change the
          customer or anything else, then review and generate — the original isn't touched.
        </div>
      )}

      {tradingSummary && (
        <div className="banner info no-print" style={{ marginTop: 12 }}>
          <strong>
            Added {tradingSummary.lines.length} line
            {tradingSummary.lines.length === 1 ? "" : "s"} from the price list.
          </strong>{" "}
          Each one keeps the document's own wording and price. Check them, and set
          any line's Disc % or Markup % below
          {tradingSummary.ignoredCount > 0 &&
            ` (${tradingSummary.ignoredCount} row${
              tradingSummary.ignoredCount === 1 ? "" : "s"
            } skipped as headers/totals)`}
          .{" "}
          <button
            className="link-btn"
            style={{ marginLeft: 8 }}
            onClick={() => setTradingSummary(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {saveState === "error" && (
        <div className="banner warn no-print" style={{ marginTop: 12 }}>
          <strong>This quote isn't saved to Past quotes yet:</strong> {saveError} — your work
          is still here. Fix anything it mentions, then review and generate again.
        </div>
      )}

      {!offline && <DataBanner load={load} onRetry={refreshCatalogue} />}

      {/* The header has no room for the title on a phone, so the choice sits
          here instead — same control, same setting. */}
      <div className="doc-type-strip no-print">
        <DocTypeSelect
          value={state.docType ?? "quotation"}
          onChange={(docType) => dispatch({ type: "SET_DOC_TYPE", docType })}
        />
      </div>

      <EditorColumns
        panel={editorPanel}
        main={
        <div className="col-main">
          <div className="top-row">
            <CustomerBlock
              customer={state.customer}
              onChange={(field, value) =>
                dispatch({ type: "SET_CUSTOMER", field, value })
              }
              onAutofill={autofillCustomer}
              history={history}
              directory={directory.active}
              quoteNumber={state.quoteNumber}
              company={state.company}
              quoteNumberFinalNote={
                identityFinal
                  ? intentKind === "revise"
                    ? "A revision's number is set for you: its original's, plus REVISED."
                    : "A saved quote keeps its number."
                  : undefined
              }
              quoteNumberPlaceholder={
                offline && takesOfflineNumber
                  ? offlineNumberPreview ?? "set when the server is back"
                  : quoteNumberPlaceholder
              }
              quoteNumberLockedNote={
                offline && takesOfflineNumber
                  ? "Working offline: new quotes use this computer's own number series, so the number can never clash with another quote."
                  : undefined
              }
              onQuoteNumber={(value) => dispatch({ type: "SET_QUOTE_NUMBER", value })}
              errors={custErrors}
            />
            <div className="stack">
              <CompanySelect
                company={state.company}
                onChange={requestCompanyChange}
                lockedNote={identityFinal ? companyLockedReason(intentKind) : undefined}
              />
              <DiscountPanel
                lines={state.lines}
                discountByCategory={state.discountByCategory}
                markupByCategory={state.markupByCategory}
                onCategoryDiscount={(group, pct) =>
                  dispatch({ type: "SET_CATEGORY_DISCOUNT", group, pct })
                }
                onCategoryMarkup={(group, pct) =>
                  dispatch({ type: "SET_CATEGORY_MARKUP", group, pct })
                }
              />
            </div>
          </div>

          <BrandTabs brand={brand} onChange={setBrand} />

          <LineBuilder
            prices={prices}
            brand={brand}
            onAdd={requestAddLine}
            onAddCustom={() => dispatch({ type: "ADD_CUSTOM_LINE" })}
          />
          <LinesTable
            lines={state.lines}
            onUpdate={(id, patch) => dispatch({ type: "UPDATE_LINE", id, patch })}
            onDelete={(id) => dispatch({ type: "DELETE_LINE", id })}
            onReorder={(id, beforeId) => dispatch({ type: "REORDER_LINE", id, beforeId })}
            onSort={(key) => dispatch({ type: "SORT_LINES", key })}
            filters={lineFilters}
            onFiltersChange={setLineFilters}
          />
        </div>
        }
        side={
        <div className="col-side">
          <Totals
            totals={totals}
            onAdditionalDiscount={(pct) =>
              dispatch({ type: "SET_ADDITIONAL_DISCOUNT", pct })
            }
          />
          <TermsPanel
            config={state.config}
            terms={state.terms}
            onChange={(patch) => dispatch({ type: "SET_TERMS", patch })}
            notes={state.notes}
            onNotesChange={(value) => dispatch({ type: "SET_NOTES", value })}
          />
        </div>
        }
      />

      {pendingLine && (
        <ConfirmModal
          title="Duplicate line"
          message={`“${pendingDesc}” is already in this quote. Add it again anyway?`}
          confirmLabel="Add anyway"
          cancelLabel="Cancel"
          onConfirm={() => {
            dispatch({
              type: "ADD_LINE",
              row: pendingLine.row,
              unit: pendingLine.unit,
              qty: pendingLine.qty,
            });
            setPendingLine(null);
          }}
          onCancel={() => setPendingLine(null)}
        />
      )}
    </div>
  );
}

function DataBanner({
  load,
  onRetry,
}: {
  load: CatalogueResult;
  onRetry: () => void;
}) {
  if (load.source === "cache") {
    const when = load.cachedAt ? new Date(load.cachedAt).toLocaleDateString() : "";
    return (
      <div className="banner warn no-print" style={{ marginTop: 12 }}>
        Using cached prices from {when}. The live catalogue is unreachable.{" "}
        <button className="ghost" style={{ padding: "2px 8px" }} onClick={onRetry}>
          Retry
        </button>
        {/* The reason was previously thrown away, leaving no way to tell an auth
            problem apart from a network one from a genuine outage. */}
        {load.error && <div className="banner-detail">{load.error}</div>}
      </div>
    );
  }
  // Seed with an error means the live fetch failed and there was no cache.
  if (load.source === "seed" && load.error) {
    return (
      <div className="banner warn no-print" style={{ marginTop: 12 }}>
        Couldn’t reach the live catalogue — using the built-in price list.{" "}
        <button className="ghost" style={{ padding: "2px 8px" }} onClick={onRetry}>
          Retry
        </button>
        <div className="banner-detail">{load.error}</div>
      </div>
    );
  }
  return null;
}
