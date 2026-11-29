/**
 * Event composition — starts every event handler and returns one teardown.
 *
 * Each Domain subscribes to the daemon events it owns itself
 * (`subscribeDaemonEvent`); App only starts and stops them, and passes in the
 * App-owned workspace snapshot flow, since Domains never import app (Domains
 * plan D7/D8).
 */
import { resetAgentLifecycleState } from "@renderer/domains/agent";
import { openLink } from "@renderer/domains/browser";
import { incrementFileTreeRefreshVersion } from "@renderer/domains/files";
import { incrementGitRefreshVersion } from "@renderer/domains/git";
import { refreshProgressingLocalTaskCount } from "@renderer/domains/local-task";
import { createNotificationEventHandlers } from "@renderer/domains/notification";
import { getQueryScope, sessionStore } from "@renderer/domains/session";
import { createTerminalEventHandlers } from "@renderer/domains/terminal";
import { startWorkbenchEventHandlers } from "@renderer/domains/workbench";
import { createWorkspaceEventHandlers, startWorkspaceListSync } from "@renderer/domains/workspace";
import { subscribeHostEvent } from "@renderer/events";
import { loadWorkspaceSnapshot } from "../commands/workspaceSnapshotFlow";
import { startQueryBindings } from "./queryBindings";
import { reloadSnapshotOnIdentityChange } from "./snapshotScopeReload";

async function loadWorkspaceSnapshotAndLocalTasks(): Promise<void> {
  await loadWorkspaceSnapshot();
  await refreshProgressingLocalTaskCount();
}

/** Starts all event handlers and returns one teardown function. */
export function startBackendEventHandlers() {
  const stopWorkspaceEventHandlers = createWorkspaceEventHandlers({
    incrementFileTreeRefreshVersion,
    incrementGitRefreshVersion,
    loadWorkspaceSnapshot: loadWorkspaceSnapshotAndLocalTasks,
  })();
  const stopNotificationEventHandlers = createNotificationEventHandlers({})();
  const stopTerminalEventHandlers = createTerminalEventHandlers({})();
  const stopWorkbenchEventHandlers = startWorkbenchEventHandlers();

  const stopQueryBindings = startQueryBindings();
  const stopWorkspaceListSync = startWorkspaceListSync();
  const stopScopeReload = reloadSnapshotOnIdentityChange({
    getScope: getQueryScope,
    subscribe: (listener) => sessionStore.subscribe(listener),
    loadSnapshot: () => loadWorkspaceSnapshot(),
  });

  // A webview asking for a new window opens the link in the app instead.
  const stopWebviewOpenUrl = subscribeHostEvent("webview.url.open", ({ url }) => {
    void openLink({ url });
  });

  return () => {
    stopWebviewOpenUrl();
    stopQueryBindings();
    stopWorkspaceListSync();
    stopScopeReload();
    stopWorkspaceEventHandlers();
    stopNotificationEventHandlers();
    stopTerminalEventHandlers();
    stopWorkbenchEventHandlers();
    resetAgentLifecycleState();
  };
}
