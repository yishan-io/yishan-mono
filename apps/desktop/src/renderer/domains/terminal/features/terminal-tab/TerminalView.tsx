import { Box } from "@mui/material";
import { useTabs } from "@renderer/app/contracts/tabs";
import { memo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { TERMINAL_COLORS } from "../../runtime/screen";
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
  const hostRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const { screen } = openTerminal(tabId, container);
    screen.show(container);
    return () => screen.hide(container);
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

  const { isFileDragOver, dropHandlers } = useTerminalFileDrop(tabId);

  return (
    <Box
      onMouseDown={() => selectTab(tabId)}
      {...dropHandlers}
      sx={{
        flex: 1,
        minHeight: 0,
        pt: 1.5,
        pl: 2,
        bgcolor: TERMINAL_COLORS.background,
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
      <Box ref={hostRef} sx={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }} />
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
