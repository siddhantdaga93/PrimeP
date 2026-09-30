// The editor's two columns: Customer, Catalogue and Line items on the left,
// Totals and Terms (the "summary") on the right, with a draggable divider and
// a control to tuck the summary away.
//
// Desktop only. Below 980px the two simply stack, exactly as they always did:
// there is no second column beside anything to resize against, a hairline
// divider is a poor touch target, and hiding the summary on a phone would only
// bury the figure a rep most needs to see. So there is no divider and no
// toggle there at all.
//
// On desktop:
//  - It always starts open, at the width the column has always had (340px), and
//    keeps that pixel width when the window is resized. Hiding it lasts for the
//    browser session only; a new day starts open.
//  - The toggle lives in the top bar next to the account chip, so it is there
//    however far the page is scrolled. Hidden, the bar also shows the grand
//    total, so the number that matters is never out of sight.
//  - Hovering the toggle while the summary is hidden floats it open for a quick
//    look (the discount and terms are live); it goes again when the pointer
//    leaves. Only a click on the toggle keeps it open.
//  - Drag the divider (or focus it and use the arrow keys) to change the width;
//    double-click it to snap back to 340px. A width the rep chose is remembered.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Group, Panel, Separator, usePanelRef } from "react-resizable-panels";
import { useMediaQuery } from "../lib/useMediaQuery";

const BREAKPOINT = "(min-width: 980px)";
const GROUP_ID = "primepipes-editor-columns";
const SIDE_PANEL_ID = "side";
const MAIN_PANEL_ID = "main";
/** The width the column has always had: the old layout's fixed second track. */
const SIDE_DEFAULT_PX = 340;
const SIDE_MIN_PX = 270;
const SIDE_MAX_PX = 560;
const MAIN_MIN_PX = 420;
const COLLAPSED_KEY = "primepipesEditorSideCollapsedV2";
const WIDTH_KEY = "primepipesEditorSideWidthV1";

/** Hidden or shown, for this browser session only, so every new day starts open. */
function readCollapsedPref(): boolean {
  try {
    return sessionStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsedPref(collapsed: boolean): void {
  try {
    sessionStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* private mode: it just won't be remembered */
  }
}

/** A width the rep dragged to, if any; anything out of range is ignored. */
function readWidthPref(): number {
  try {
    const n = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(n) && n >= SIDE_MIN_PX && n <= SIDE_MAX_PX ? Math.round(n) : SIDE_DEFAULT_PX;
  } catch {
    return SIDE_DEFAULT_PX;
  }
}

function writeWidthPref(px: number): void {
  try {
    if (px === SIDE_DEFAULT_PX) localStorage.removeItem(WIDTH_KEY);
    else localStorage.setItem(WIDTH_KEY, String(px));
  } catch {
    /* private mode: it just won't be remembered */
  }
}

/**
 * The summary column's state and controls, shared by the top-bar toggle and the
 * columns themselves (which are in different parts of the page).
 */
export function useEditorPanel() {
  const isDesktop = useMediaQuery(BREAKPOINT);
  const panelRef = usePanelRef();
  // Starts from this session's choice so a hidden column doesn't flash open.
  const [collapsed, setCollapsed] = useState(readCollapsedPref);
  // True until that choice has been applied on mount: the layout changes that
  // setup causes are not the rep choosing anything.
  const restoring = useRef(true);
  // The quick look: the hidden column floated open while the pointer is over
  // the toggle. Never kept; a click on the toggle is what opens it for good.
  const [peek, setPeek] = useState(false);
  const [peekTop, setPeekTop] = useState(84);
  const closeTimer = useRef<number | undefined>(undefined);
  const innerRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLDivElement>(null);

  function openPeek() {
    window.clearTimeout(closeTimer.current);
    if (!collapsed) return;
    // Under the top bar, wherever the page is scrolled to.
    const bar = document.querySelector(".app-header")?.getBoundingClientRect().bottom ?? 76;
    setPeekTop(Math.round(bar) + 8);
    setPeek(true);
  }

  /** After a beat, so the pointer can cross the gap between the toggle and the peek. */
  function closePeekSoon() {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      // Someone typing in it (or with a dropdown open) is not "gone".
      if (innerRef.current?.contains(document.activeElement)) return;
      setPeek(false);
    }, 220);
  }

  function toggle() {
    const panel = panelRef.current;
    if (!panel) return;
    window.clearTimeout(closeTimer.current);
    setPeek(false);
    if (panel.isCollapsed()) {
      panel.expand();
      // Back to exactly the width it had (340px, or the one the rep chose), not
      // whatever the slide had reached when it was last measured.
      const restore = () => {
        const p = panelRef.current;
        if (p && !p.isCollapsed()) p.resize(readWidthPref());
      };
      window.requestAnimationFrame(restore);
      // Once the divider is back in the layout (it takes room the panel was
      // measured without), settle it exactly.
      window.setTimeout(restore, 320);
    } else {
      panel.collapse();
    }
  }

  // Not hidden any more (opened, or the width was dragged back): no peek.
  useEffect(() => {
    if (!collapsed) setPeek(false);
  }, [collapsed]);

  // Escape, or a click anywhere else, puts the quick look away.
  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPeek(false);
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (innerRef.current?.contains(t) || cornerRef.current?.contains(t)) return;
      setPeek(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [peek]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  return {
    isDesktop,
    panelRef,
    collapsed,
    setCollapsed,
    restoring,
    peek,
    peekTop,
    innerRef,
    cornerRef,
    openPeek,
    closePeekSoon,
    toggle,
  };
}

export type EditorPanel = ReturnType<typeof useEditorPanel>;

/** A window with a panel on its right; `open` fills that panel. */
function PanelIcon({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 3v10" stroke="currentColor" strokeWidth="1.5" />
      {open && <rect x="10.5" y="3.5" width="3" height="9" fill="currentColor" opacity="0.28" />}
    </svg>
  );
}

type ToggleProps = {
  panel: EditorPanel;
  /** The grand total, already formatted, shown beside the toggle while hidden. */
  grandTotal?: string;
};

/**
 * The summary toggle, for the top bar. Icon only while the summary is showing;
 * hidden, the grand total sits beside it. Grand total, not sub total: it is the
 * figure the customer pays, GST and rounding included, and the label says so.
 */
export function EditorPanelToggle({ panel, grandTotal }: ToggleProps) {
  const { collapsed, peek } = panel;
  return (
    <div
      className="header-panel"
      ref={panel.cornerRef}
      data-peek={peek ? "true" : "false"}
      onMouseEnter={panel.openPeek}
      onMouseLeave={panel.closePeekSoon}
    >
      {collapsed && grandTotal && (
        <div className="panel-total" title="Grand total, including GST. Open the summary for the breakdown.">
          <span className="panel-total-label">Grand total</span>
          <strong className="panel-total-amount">{grandTotal}</strong>
        </div>
      )}
      <button
        type="button"
        className="editor-panel-toggle"
        onClick={panel.toggle}
        onFocus={(e) => {
          // Keyboard users get the quick look too: on focus, not on a mouse click.
          if (e.currentTarget.matches(":focus-visible")) panel.openPeek();
        }}
        onBlur={panel.closePeekSoon}
        aria-label={collapsed ? "Show summary panel" : "Hide summary panel"}
        aria-expanded={!collapsed}
      >
        <PanelIcon open={!collapsed} />
        <span className="editor-tip" role="tooltip">
          {collapsed ? "Show summary" : "Hide summary"}
        </span>
      </button>
    </div>
  );
}

type Props = {
  panel: EditorPanel;
  main: ReactNode;
  side: ReactNode;
};

export default function EditorColumns({ panel, main, side }: Props) {
  const { isDesktop, panelRef, collapsed, setCollapsed, restoring, peek, peekTop, innerRef } = panel;
  // Motion is switched on once this session's choice has been applied, so a
  // column that was hidden earlier doesn't visibly slide shut on load.
  const [settled, setSettled] = useState(false);
  // Read once: the width the Panel starts at (its later size is the library's).
  const startWidth = useRef(readWidthPref());

  useEffect(() => {
    if (!isDesktop) return;
    restoring.current = true;
    const timer = window.setTimeout(() => {
      const p = panelRef.current;
      if (p && readCollapsedPref() && !p.isCollapsed()) p.collapse();
      restoring.current = false;
    }, 0);
    const settle = window.setTimeout(() => setSettled(true), 120);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(settle);
    };
  }, [isDesktop, panelRef, restoring]);

  function resetWidth() {
    const p = panelRef.current;
    if (!p) return;
    if (p.isCollapsed()) p.expand();
    p.resize(SIDE_DEFAULT_PX);
    writeWidthPref(SIDE_DEFAULT_PX);
  }

  if (!isDesktop) {
    return (
      <div className="layout">
        {main}
        {side}
      </div>
    );
  }

  return (
    <div
      className="layout layout-resizable"
      data-side-collapsed={collapsed ? "true" : "false"}
      data-animate={settled ? "true" : "false"}
    >
      <Group
        id={GROUP_ID}
        orientation="horizontal"
        onLayoutChanged={(_layout, meta) => {
          if (restoring.current) return;
          const p = panelRef.current;
          if (!p) return;
          writeCollapsedPref(p.isCollapsed());
          // Only a width the rep chose, by dragging the divider or with the
          // keyboard, is kept. Hiding, showing and window changes are not
          // choices, and would otherwise record whatever width the slide
          // happened to pass through.
          if (meta.isUserInteraction && !p.isCollapsed()) {
            const px = Math.round(p.getSize().inPixels);
            if (px >= SIDE_MIN_PX && px <= SIDE_MAX_PX) writeWidthPref(px);
          }
        }}
        className="editor-columns-group"
      >
        <Panel id={MAIN_PANEL_ID} minSize={MAIN_MIN_PX} className="editor-columns-main">
          {main}
        </Panel>
        <Separator
          className="editor-columns-separator no-print"
          onDoubleClick={resetWidth}
          title="Drag to resize · double-click to reset"
        />
        <Panel
          id={SIDE_PANEL_ID}
          panelRef={panelRef}
          defaultSize={startWidth.current}
          minSize={SIDE_MIN_PX}
          maxSize={SIDE_MAX_PX}
          collapsible
          collapsedSize={0}
          // Like the old fixed column: the summary keeps its width when the
          // window changes, and the main column takes up the difference.
          groupResizeBehavior="preserve-pixel-size"
          onResize={(size) => setCollapsed(size.inPixels < 1)}
          className="editor-columns-side"
        >
          <div
            ref={innerRef}
            className={
              "editor-side-inner" + (collapsed ? " is-collapsed" : "") + (collapsed && peek ? " is-peeking" : "")
            }
            style={collapsed && peek ? { top: peekTop } : undefined}
            onMouseEnter={panel.openPeek}
            onMouseLeave={panel.closePeekSoon}
            onBlur={panel.closePeekSoon}
          >
            {collapsed && (
              <div className="editor-peek-caption" aria-hidden={!peek}>
                Quick look. Click the icon above to keep it open.
              </div>
            )}
            {side}
          </div>
        </Panel>
      </Group>
    </div>
  );
}
