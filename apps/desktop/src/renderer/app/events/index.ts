/**
 * Event composition — starts every event handler and returns one teardown.
 *
 * Each Domain subscribes to the daemon events it owns itself
 * (`subscribeDaemonEvent`) and reacts to the data it depends on; App only
 * starts and stops them.
 */
import { resetAgentLifecycleState } from "@renderer/domains/agent";
import {
  startAgentTaskRunSessions,
  startAgentTerminalSessionSync,
  startAgentWorkspaceSync,
} from "@renderer/domains/agent";
import { startBrowserSessionSync } from "@renderer/domains/browser";
import { startFileSessionSync, startFileTreeEventHandlers } from "@renderer/domains/files";
import { startDiffSessionSync, startGitEventHandlers } from "@renderer/domains/git";
import { startLocalTaskEventHandlers, startProgressingCountSync } from "@renderer/domains/local-task";
import { createNotificationEventHandlers } from "@renderer/domains/notification";
import { createTerminalEventHandlers } from "@renderer/domains/terminal";
import {
  startClearSelectedUnread,
  startGitLocalPromotion,
  startWorkspaceEventHandlers,
  startWorkspaceListReloadOnIdentityChange,
  startWorkspaceListSync,
  startWorkspaceStatusCleanup,
} from "@renderer/domains/workspace";
import { tabKinds } from "../tabs/tabKinds";
import { startTabSessionSync } from "../tabs/tabSessionSync";
import { startActivationSync } from "./activationSync";
import { startDaemonIdentitySync } from "./daemonIdentitySync";
import { startOverlayOrgSync } from "./overlayOrgSync";
import { startFileTreeRevealSync, startWorkspaceTabSync } from "./workspaceTabSync";

/** Starts all event handlers and returns one teardown function. */
export function startEvents() {
  const stopDaemonIdentitySync = startDaemonIdentitySync();
  const stopWorkspaceEventHandlers = startWorkspaceEventHandlers();
  const stopGitEventHandlers = startGitEventHandlers();
  const stopFileTreeEventHandlers = startFileTreeEventHandlers();
  const stopAgentTaskRunSessions = startAgentTaskRunSessions();
  const stopAgentTerminalSessionSync = startAgentTerminalSessionSync();
  const stopNotificationEventHandlers = createNotificationEventHandlers({})();
  const stopTerminalEventHandlers = createTerminalEventHandlers({})();
  const stopAgentWorkspaceSync = startAgentWorkspaceSync();
  const stopFileSessionSync = startFileSessionSync();
  const stopDiffSessionSync = startDiffSessionSync();
  const stopBrowserSessionSync = startBrowserSessionSync();

  const stopLocalTaskEventHandlers = startLocalTaskEventHandlers();
  const stopWorkspaceListSync = startWorkspaceListSync();
  const stopWorkspaceTabSync = startWorkspaceTabSync();
  const stopFileTreeRevealSync = startFileTreeRevealSync();
  const stopActivationSync = startActivationSync();
  const stopOverlayOrgSync = startOverlayOrgSync();
  const stopWorkspaceStatusCleanup = startWorkspaceStatusCleanup();
  const stopClearSelectedUnread = startClearSelectedUnread();
  const stopGitLocalPromotion = startGitLocalPromotion();
  const stopTabSessionSync = startTabSessionSync(tabKinds);
  const stopScopeReload = startWorkspaceListReloadOnIdentityChange();
  const stopProgressingCountSync = startProgressingCountSync();

  return () => {
    stopLocalTaskEventHandlers();
    stopWorkspaceListSync();
    stopWorkspaceTabSync();
    stopFileTreeRevealSync();
    stopActivationSync();
    stopOverlayOrgSync();
    stopWorkspaceStatusCleanup();
    stopClearSelectedUnread();
    stopGitLocalPromotion();
    stopTabSessionSync();
    stopScopeReload();
    stopProgressingCountSync();
    stopWorkspaceEventHandlers();
    stopGitEventHandlers();
    stopFileTreeEventHandlers();
    stopAgentTaskRunSessions();
    stopAgentTerminalSessionSync();
    stopNotificationEventHandlers();
    stopTerminalEventHandlers();
    stopAgentWorkspaceSync();
    stopFileSessionSync();
    stopDiffSessionSync();
    stopBrowserSessionSync();
    resetAgentLifecycleState();
    stopDaemonIdentitySync();
  };
}
