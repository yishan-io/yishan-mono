import { popupStore } from "@renderer/app/state/popupStore";
import { splitPaneStore } from "@renderer/app/state/splitPaneStore";
import { tabStore } from "@renderer/app/state/tabStore";
import { agentSessionStore } from "@renderer/domains/agent";
import { fileTreeStore } from "@renderer/domains/files";
import { keybindingSettingsStore } from "@renderer/domains/settings";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { closeWorkspace, openCreateWorkspaceDialog, workspaceSelectionStore } from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { getShortcutDefinitions } from "../../shortcuts/keybindings";
import { compileShortcutDefinitions } from "../../shortcuts/shortcutRunner";
import type { ShortcutActionRegistry } from "../../shortcuts/types";
import {
  activateWorkspacePane,
  focusWorkspaceFileTree,
  toggleLeftPaneVisibility,
  toggleRightPaneVisibility,
} from "../commands/paneCommands";
import { closeTabWithCleanup } from "../commands/tabCloseHandler";
import { startShortcutRuntime } from "./shortcutRuntime";
import { requestTabFocus } from "./tabFocusIntent";

const WORKSPACE_ROUTE = "/";

/**
 * Narrow action registry for the shortcut runtime (Desktop 11 Phase 46).
 * The members are stable module-level functions; the object identity is
 * constant, so it needs no memoization.
 */
const shortcutActions: ShortcutActionRegistry = {
  activateWorkspacePane,
  closeTab: closeTabWithCleanup,
  closeWorkspace,
  deleteSelectedFileTreeEntry: () => fileTreeStore.getState().requestDeleteSelection(),
  focusWorkspaceFileTree,
  openCreateWorkspaceDialog,
  openEntryInExternalApp: (input) => getDesktopHostBridge().openEntryInExternalApp(input),
  openAgentChat: (input) => {
    agentSessionStore.getState().open(input);
  },
  openTerminal: (input) => {
    terminalSessionStore.getState().open(input);
  },
  openWorkspaceFileSearch: () => fileTreeStore.getState().requestFileSearch(),
  selectTab: (tabId) => tabStore.getState().selectTab(tabId),
  focusAgentComposer: (tabId) => requestTabFocus(tabId, "agent-composer", "manual"),
  toggleLeftPaneVisibility,
  toggleRightPaneVisibility,
  undoFileTreeOperation: () => fileTreeStore.getState().requestUndo(),
};

/** Registers centralized workspace shortcuts and keeps handlers in sync with latest context. */
export function useShortcuts(): void {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const tabStoreState = tabStore((state) => state);
  const activeWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const splitPaneStoreState = splitPaneStore((state) => state);
  const isPopupOpen = popupStore((state) => state.isPopupOpen);
  const overridesById = keybindingSettingsStore((state) => state.overridesById);
  const isCaptureActive = keybindingSettingsStore((state) => state.isCaptureActive);

  const isWorkspaceRoute = location.pathname === WORKSPACE_ROUTE;

  const context = useMemo(
    () => ({
      pathname: location.pathname,
      isWorkspaceRoute,
      isPopupOpen,
      tabStoreState,
      activeWorkspaceId,
      splitPaneStoreState,
      terminalTabTitle: t("terminal.title"),
      commands: shortcutActions,
      navigate,
    }),
    [
      isPopupOpen,
      isWorkspaceRoute,
      location.pathname,
      navigate,
      splitPaneStoreState,
      tabStoreState,
      t,
      activeWorkspaceId,
    ],
  );

  const contextRef = useRef(context);
  const isMac = window.desktop?.platform === "darwin";
  const definitions = useMemo(() => getShortcutDefinitions(overridesById), [overridesById]);
  const compiledDefinitions = useMemo(() => compileShortcutDefinitions(definitions, isMac), [definitions, isMac]);

  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  useEffect(() => {
    return startShortcutRuntime({
      getCompiledDefinitions: () => compiledDefinitions,
      getContext: () => contextRef.current,
      isCaptureActive: () => isCaptureActive,
    });
  }, [compiledDefinitions, isCaptureActive]);
}
