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
import { openLink, startBrowserSessionSync } from "@renderer/domains/browser";
import { startFileSessionSync, startFileTreeEventHandlers } from "@renderer/domains/files";
import { startDiffSessionSync, startGitEventHandlers } from "@renderer/domains/git";
import { startProgressingCountSync } from "@renderer/domains/local-task";
import { createNotificationEventHandlers } from "@renderer/domains/notification";
import { createTerminalEventHandlers } from "@renderer/domains/terminal";
import {
  startWorkspaceEventHandlers,
  startWorkspaceListReloadOnIdentityChange,
  startWorkspaceListSync,
} from "@renderer/domains/workspace";
import { subscribeHostEvent } from "@renderer/transport/host/hostEvents";
import { tabKinds } from "../registry/tabKinds";
import { startActivationSync } from "./activationSync";
import { startQueryBindings } from "./queryBindings";
import { startTabSessionSync } from "./tabSessionSync";
import { startFileTreeRevealSync, startWorkspaceTabSync } from "./workspaceTabSync";

/** Starts all event handlers and returns one teardown function. */
export function startBackendEventHandlers() {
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

  const stopQueryBindings = startQueryBindings();
  const stopWorkspaceListSync = startWorkspaceListSync();
  const stopWorkspaceTabSync = startWorkspaceTabSync();
  const stopFileTreeRevealSync = startFileTreeRevealSync();
  const stopActivationSync = startActivationSync();
  const stopTabSessionSync = startTabSessionSync(tabKinds);
  const stopScopeReload = startWorkspaceListReloadOnIdentityChange();
  const stopProgressingCountSync = startProgressingCountSync();

  // A webview asking for a new window opens the link in the app instead.
  const stopWebviewOpenUrl = subscribeHostEvent("webview.url.open", ({ url }) => {
    void openLink({ url });
  });

  return () => {
    stopWebviewOpenUrl();
    stopQueryBindings();
    stopWorkspaceListSync();
    stopWorkspaceTabSync();
    stopFileTreeRevealSync();
    stopActivationSync();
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
  };
}
