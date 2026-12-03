import { Box } from "@mui/material";
import { useTabs } from "@renderer/app/contracts/tabs";
import { memo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getTerminal, openTerminal } from "../../runtime/terminals";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { TerminalSearchPanel } from "./TerminalSearchPanel";
import { useTerminalFileDrop } from "./useTerminalFileDrop";
import { useTerminalSearchState } from "./useTerminalSearchState";
import { useTerminalWakeRecovery } from "./useTerminalWakeRecovery";

type TerminalViewProps = {
  /** The terminal session's id (also its tab's id). */
  tabId: string;
};

/** Shows a session's terminal, which outlives this view, and adds search and file drop. */
export const TerminalView = memo(function TerminalView({ tabId }: TerminalViewProps) {
  const { t } = useTranslation();
  useViewedWhileFocused(tabId);
  const { select: selectTab, focus: tabFocus } = useTabs();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const placeholderRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const placeholder = placeholderRef.current;
    if (!placeholder) return;

    const { screen } = openTerminal(tabId);
    screen.show(placeholder);
    return () => screen.hide(placeholder);
  }, [tabId]);

  // A terminal tab that was just revealed takes focus; the request waits until this view is mounted.
  useEffect(() => {
    const apply = (requestedTabId: string, request: { target: string }) => {
      if (requestedTabId !== tabId || request.target !== "terminal") return;
      tabFocus.consume(tabId);
      getTerminal(tabId)?.screen.focus();
    };
    const pending = tabFocus.get(tabId);
    if (pending) apply(tabId, pending);
    return tabFocus.subscribe(apply);
  }, [tabFocus, tabId]);

  useEffect(() => {
    const hostElement = getTerminal(tabId)?.screen.hostElement;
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

  const searchState = useTerminalSearchState({
    tabId,
    searchInputRef,
  });
  const {
    isSearchOpen: isSearchPanelOpen,
    searchQuery: terminalSearchQuery,
    setSearchQuery: setTerminalSearchQuery,
    runTerminalSearch,
    closeSearchPanel,
  } = searchState;

  const { isFileDragOver } = useTerminalFileDrop(tabId);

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
            {t("terminal.dropToInsertPath")}
          </Box>
        </Box>
      ) : null}
      {isSearchPanelOpen ? (
        <TerminalSearchPanel
          anchorRef={containerRef}
          inputRef={searchInputRef}
          query={terminalSearchQuery}
          onQueryChange={setTerminalSearchQuery}
          onPrevious={() => {
            runTerminalSearch("previous");
          }}
          onNext={() => {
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
