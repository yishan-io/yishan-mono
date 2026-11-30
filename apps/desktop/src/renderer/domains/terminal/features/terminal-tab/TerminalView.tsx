import { Box } from "@mui/material";
import type { SearchAddon } from "@xterm/addon-search";
import type { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useTabs } from "@renderer/app/contracts/tabs";
import { useWorkspace } from "@renderer/domains/workspace";
import { memo, useEffect, useRef } from "react";
import {
  attachTerminalRuntime,
  detachTerminalRuntime,
  ensureTerminalRuntime,
  getTerminalRuntime,
  requestTerminalRuntimeFocus,
} from "../../runtime/terminalRuntimeRegistry";
import { initTerminalSessionLifecycle } from "../../runtime/terminalSessionService";
import { terminalFocusStore } from "../../state/terminalFocusStore";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { TerminalSearchPanel } from "./TerminalSearchPanel";
import { useTerminalFileDrop } from "./useTerminalFileDrop";
import { useTerminalSearchState } from "./useTerminalSearchState";
import { useTerminalWakeRecovery } from "./useTerminalWakeRecovery";

type TerminalViewProps = {
  /** The terminal session's id (also its tab's id). */
  tabId: string;
  focusRequestKey?: number;
};

/**
 * Thin React adapter for a registry-managed terminal runtime.
 *
 * This component does NOT own the xterm Terminal instance. Instead it:
 * 1. Ensures a runtime entry exists in the registry (idempotent).
 * 2. Attaches the runtime's host element to a visible placeholder on mount.
 * 3. Detaches on unmount (terminal stays alive in offscreen parking area).
 * 4. Manages UI-only concerns: search panel, drag/drop overlay, focus, keyboard shortcuts.
 */
export const TerminalView = memo(function TerminalView({ tabId, focusRequestKey = 0 }: TerminalViewProps) {
  const session = terminalSessionStore((state) => state.sessions[tabId]);
  const worktreePath = useWorkspace(session?.workspaceId)?.worktreePath;
  // Seeds a runtime that does not exist yet; the session keeps the live values.
  const tabData = {
    workspaceId: session?.workspaceId ?? "",
    worktreePath,
    paneId: session?.paneId,
    launchCommand: session?.launchCommand,
    agentKind: session?.agentKind,
  };
  useViewedWhileFocused(tabId);
  const { select: selectTab } = useTabs();
  const tabFocus = useTabs().focus;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const placeholderRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const hasPendingAutoFocus = terminalFocusStore((state) => Boolean(state.pendingTabIds[tabId]));

  // Stable refs that point into the registry entry — these survive remount.
  const xtermRef = useRef<Terminal | null>(null);
  const searchAddonRef = useRef<SearchAddon | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  // Sync refs from registry on every render (cheap, no allocation).
  const entry = getTerminalRuntime(tabId);
  if (entry) {
    xtermRef.current = entry.terminal;
    searchAddonRef.current = entry.searchAddon;
    sessionIdRef.current = entry.sessionId;
  }

  // ─── Attach/Detach Lifecycle ────────────────────────────────────────────────

  // biome-ignore lint/correctness/useExhaustiveDependencies: attach once per tab; tabData only seeds a runtime that does not exist yet, so its changes must not detach and re-attach the terminal.
  useEffect(() => {
    const placeholder = placeholderRef.current;
    if (!placeholder) {
      return;
    }

    // Ensure runtime exists and session lifecycle is initialized.
    const runtime = ensureTerminalRuntime(tabId, tabData);
    initTerminalSessionLifecycle(tabId, tabData);

    // Sync refs after ensure (in case this is the first render).
    xtermRef.current = runtime.terminal;
    searchAddonRef.current = runtime.searchAddon;
    sessionIdRef.current = runtime.sessionId;

    // Attach the terminal host to overlay this placeholder.
    attachTerminalRuntime(tabId, placeholder);

    return () => {
      detachTerminalRuntime(tabId, placeholder);
    };
  }, [tabId]);

  // A terminal tab that was just revealed asks for focus: the request waits in the focus store until the view is attached.
  useEffect(() => {
    const apply = (requestedTabId: string, request: { target: string }) => {
      if (requestedTabId !== tabId || request.target !== "terminal") return;
      tabFocus.consume(tabId);
      terminalFocusStore.getState().requestFocus(tabId);
    };
    const pending = tabFocus.get(tabId);
    if (pending) apply(tabId, pending);
    return tabFocus.subscribe(apply);
  }, [tabFocus, tabId]);

  useEffect(() => {
    if (hasPendingAutoFocus && terminalFocusStore.getState().consumeFocus(tabId)) {
      requestTerminalRuntimeFocus(tabId);
    }
  }, [hasPendingAutoFocus, tabId]);

  useEffect(() => {
    if (focusRequestKey <= 0) {
      return;
    }
    requestTerminalRuntimeFocus(tabId);
  }, [focusRequestKey, tabId]);

  useEffect(() => {
    const hostElement = getTerminalRuntime(tabId)?.hostElement;
    if (!hostElement) {
      return;
    }

    const handleMouseDown = () => {
      selectTab(tabId);
    };

    hostElement.addEventListener("mousedown", handleMouseDown);
    return () => {
      hostElement.removeEventListener("mousedown", handleMouseDown);
    };
  }, [selectTab, tabId]);

  useTerminalWakeRecovery(tabId);

  // ─── Search ─────────────────────────────────────────────────────────────────

  const searchState = useTerminalSearchState({
    searchInputRef,
    xtermRef,
    searchAddonRef,
  });
  const {
    isSearchOpen: isSearchPanelOpen,
    searchQuery: terminalSearchQuery,
    setSearchQuery: setTerminalSearchQuery,
    runTerminalSearch,
    closeSearchPanel,
  } = searchState;

  // ─── File Drop ──────────────────────────────────────────────────────────────

  const { isFileDragOver } = useTerminalFileDrop({
    tabId,
    xtermRef,
    sessionIdRef,
  });

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <Box
      ref={containerRef}
      sx={{
        flex: 1,
        minHeight: 0,
        pt: 1.5,
        pl: 2,
        bgcolor: "#2b3038",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {isFileDragOver ? (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            bgcolor: (theme) => `${theme.palette.primary.main}14`,
            border: "2px dashed",
            borderColor: "primary.main",
            borderRadius: 1,
            pointerEvents: "none",
          }}
        >
          <Box
            sx={{
              typography: "body2",
              color: "primary.main",
              fontWeight: 500,
              px: 2,
              py: 0.75,
              borderRadius: 1,
              bgcolor: "rgba(0, 0, 0, 0.6)",
            }}
          >
            Drop to insert file path
          </Box>
        </Box>
      ) : null}
      {isSearchPanelOpen ? (
        <TerminalSearchPanel
          anchorRef={containerRef}
          searchInputRef={searchInputRef}
          searchQuery={terminalSearchQuery}
          onSearchQueryChange={setTerminalSearchQuery}
          onSearchPrevious={() => {
            runTerminalSearch("previous");
          }}
          onSearchNext={() => {
            runTerminalSearch("next");
          }}
          onClose={closeSearchPanel}
        />
      ) : null}
      <Box
        ref={placeholderRef}
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
          pointerEvents: "none",
        }}
      />
    </Box>
  );
});

/** Marks the session as viewed while its view is mounted in a focused, visible window. */
function useViewedWhileFocused(sessionId: string): void {
  useEffect(() => {
    const update = () =>
      terminalSessionStore
        .getState()
        .setViewed(sessionId, document.hasFocus() && document.visibilityState === "visible");
    update();
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
      terminalSessionStore.getState().setViewed(sessionId, false);
    };
  }, [sessionId]);
}
