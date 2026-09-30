// The editor's two columns — Customer, Catalogue and Line items on the left,
// Totals and Terms on the right — with a draggable divider and a control to
// tuck the right-hand column away.
//
// Desktop only. Below 980px the two simply stack, exactly as they always did:
// there is no second column beside anything to resize against, a hairline
// divider is a poor touch target, and hiding the summary on a phone would only
// bury the figure a rep most needs to see. So there is no handle and no
// toggle there at all.
//
// On desktop:
//  - A slim toolbar above both columns holds one control: the summary toggle,
//    top-right, outside any card. It stays put whether the column is shown or
//    hidden, so nothing jumps when it is used.
//  - Hidden, the column is properly gone — the divider and grip go with it —
//    and the toolbar shows just the grand total beside the toggle.
//  - Drag the divider (or focus it and use the arrow keys) to change the
//    column's width; double-click it to snap back to the default.
//  - The width and hidden/shown state are remembered per browser.
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  usePanelRef,
} from "react-resizable-panels";
import { useMediaQuery } from "../lib/useMediaQuery";

const BREAKPOINT = "(min-width: 980px)";
const GROUP_ID = "primepipes-editor-columns";
const SIDE_PANEL_ID = "side";
const MAIN_PANEL_ID = "main";
const SIDE_DEFAULT_PX = 340;
const SIDE_MIN_PX = 270;
const SIDE_MAX_PX = 560;
const MAIN_MIN_PX = 420;
const COLLAPSED_KEY = "primepipesEditorSideCollapsedV1";

function readCollapsedPref(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsedPref(collapsed: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* private mode — it just won't be remembered */
  }
}

type Props = {
  main: ReactNode;
  side: ReactNode;
  /** Shown on the tab that brings the hidden column back — the grand total. */
  summary?: string;
};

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

export default function EditorColumns({ main, side, summary }: Props) {
  const isDesktop = useMediaQuery(BREAKPOINT);
  const sidePanelRef = usePanelRef();
  // Starts from the remembered choice so a hidden column doesn't flash open.
  const [collapsed, setCollapsed] = useState(readCollapsedPref);
  // True until the remembered hidden/shown choice has been applied on mount —
  // the layout changes that setup causes are not the rep choosing anything.
  const restoring = useRef(true);
  // Motion is switched on once the remembered state has been applied, so a
  // column that was hidden last time doesn't visibly slide shut on page load.
  const [settled, setSettled] = useState(false);
  // Storage access can throw in a private window or with site data cleared —
  // never worth losing the whole editor over a remembered column width.
  const storage = useRef<Storage | undefined>(undefined);
  try {
    storage.current = window.localStorage;
  } catch {
    storage.current = undefined;
  }
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: GROUP_ID,
    storage: storage.current,
    // A resize that crosses back over the 980px breakpoint remounts this
    // Group, and for a moment it can render at a width narrower than
    // MAIN_MIN_PX + SIDE_MIN_PX combined before the stacked layout below takes
    // over — the resulting constraint-driven shrink is not the rep choosing a
    // width, so it must never overwrite the one they did choose.
    onlySaveAfterUserInteractions: true,
  });

  // The saved column widths only record what the rep dragged, not a hide
  // done with the button, so that choice is kept separately and re-applied.
  useEffect(() => {
    if (!isDesktop) return;
    restoring.current = true;
    const timer = window.setTimeout(() => {
      const panel = sidePanelRef.current;
      if (panel && readCollapsedPref() && !panel.isCollapsed()) panel.collapse();
      restoring.current = false;
    }, 0);
    const settle = window.setTimeout(() => setSettled(true), 120);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(settle);
    };
  }, [isDesktop, sidePanelRef]);

  function toggleSide() {
    const panel = sidePanelRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) panel.expand();
    else panel.collapse();
  }

  function resetWidth() {
    const panel = sidePanelRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) panel.expand();
    panel.resize(SIDE_DEFAULT_PX);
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
      <div className="editor-toolbar no-print">
        {collapsed && summary && (
          <div className="editor-total-readout" aria-live="polite">
            <span>Total</span>
            <strong>{summary}</strong>
          </div>
        )}
        <button
          type="button"
          className="editor-panel-toggle"
          onClick={toggleSide}
          aria-label={collapsed ? "Show summary panel" : "Hide summary panel"}
          aria-expanded={!collapsed}
        >
          <PanelIcon open={!collapsed} />
          <span className="editor-tip" role="tooltip">
            {collapsed ? "Show summary" : "Hide summary"}
          </span>
        </button>
      </div>
      <Group
        id={GROUP_ID}
        orientation="horizontal"
        defaultLayout={defaultLayout}
        onLayoutChanged={(layout, meta) => {
          onLayoutChanged(layout, meta);
          if (!restoring.current) writeCollapsedPref(Boolean(sidePanelRef.current?.isCollapsed()));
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
        >
          <span className="editor-columns-grip" aria-hidden="true" />
        </Separator>
        <Panel
          id={SIDE_PANEL_ID}
          panelRef={sidePanelRef}
          defaultSize={SIDE_DEFAULT_PX}
          minSize={SIDE_MIN_PX}
          maxSize={SIDE_MAX_PX}
          collapsible
          collapsedSize={0}
          onResize={(size) => setCollapsed(size.inPixels < 1)}
          className="editor-columns-side"
        >
          <div className={collapsed ? "editor-side-inner is-collapsed" : "editor-side-inner"}>{side}</div>
        </Panel>
      </Group>
    </div>
  );
}
