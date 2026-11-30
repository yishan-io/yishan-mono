/**
 * Event composition — starts every event handler and returns one teardown.
 *
 * Each Domain subscribes to the daemon events it owns itself
 * (`subscribeDaemonEvent`) and reacts to the data it depends on; App only
 * starts and stops them.
 */
import { resetAgentLifecycleState } from "@renderer/domains/agent";
import { startAgentWorkspaceSync } from "@renderer/domains/agent";
import { openLink } from "@renderer/domains/browser";
import { startFileSessionSync } from "@renderer/domains/files";
import { startDiffSessionSync } from "@renderer/domains/git";
import { startProgressingCountSync } from "@renderer/domains/local-task";
import { createNotificationEventHandlers } from "@renderer/domains/notification";
import { createTerminalEventHandlers } from "@renderer/domains/terminal";
import { setActiveWorkspaceIdReader, startWorkbenchEventHandlers } from "@renderer/domains/workbench";
import {
  startWorkspaceEventHandlers,
  startWorkspaceListReloadOnIdentityChange,
  startWorkspaceListSync,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { subscribeHostEvent } from "@renderer/events";
import { startActivationSync } from "../workbench/activationSync";
import { tabKinds } from "../workbench/tabKinds";
import { startTabSessionSync } from "../workbench/tabSessionSync";
import { startQueryBindings } from "./queryBindings";

/** Starts all event handlers and returns one teardown function. */
export function startBackendEventHandlers() {
  const stopWorkspaceEventHandlers = startWorkspaceEventHandlers();
  const stopNotificationEventHandlers = createNotificationEventHandlers({})();
  const stopTerminalEventHandlers = createTerminalEventHandlers({})();
  const stopAgentWorkspaceSync = startAgentWorkspaceSync();
  const stopFileSessionSync = startFileSessionSync();
  const stopDiffSessionSync = startDiffSessionSync();
  const stopWorkbenchEventHandlers = startWorkbenchEventHandlers();

  const stopQueryBindings = startQueryBindings();
  const stopWorkspaceListSync = startWorkspaceListSync();
  setActiveWorkspaceIdReader(() => workspaceSelectionStore.getState().activeWorkspaceId);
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
    stopActivationSync();
    stopTabSessionSync();
    stopScopeReload();
    stopProgressingCountSync();
    stopWorkspaceEventHandlers();
    stopNotificationEventHandlers();
    stopTerminalEventHandlers();
    stopAgentWorkspaceSync();
    stopFileSessionSync();
    stopDiffSessionSync();
    stopWorkbenchEventHandlers();
    resetAgentLifecycleState();
  };
}
