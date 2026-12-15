/**
 * Event composition — starts every event handler and returns one teardown.
 *
 * Each Domain subscribes to the daemon events it owns itself
 * (`subscribeDaemonEvent`) and reacts to the data it depends on; App only
 * starts and stops them.
 */
import { resetAgentStatuses } from "@renderer/domains/agent";
import {
  startAgentChatAdoption,
  startAgentTaskRunSessions,
  startAgentTerminalSessionSync,
  startAgentWorkspaceSync,
  startPointSync,
  startSandboxSync,
  startSideQuestionSync,
} from "@renderer/domains/agent";
import { startAutomationEventHandlers } from "@renderer/domains/automation";
import { startBrowserAgentHost, startBrowserSessionSync } from "@renderer/domains/browser";
import { startFileSessionSync } from "@renderer/domains/files";
import { startDiffSessionSync, startGitEventHandlers, startPullRequestNotifications } from "@renderer/domains/git";
import { startLocalTaskEventHandlers, startProgressingCountSync } from "@renderer/domains/local-task";
import { startNotificationEventHandlers } from "@renderer/domains/notification";
import { startAuthExpiredSync } from "@renderer/domains/session";
import { startSubscriptionUsageSync } from "@renderer/domains/subscription-usage";
import { startTerminalSessionSync } from "@renderer/domains/terminal";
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
import { startFileTreeRevealSync, startWorkspaceTabSync } from "./workspaceTabSync";

/** Starts all event handlers and returns one teardown function. */
export function startEvents() {
  const stopDaemonIdentitySync = startDaemonIdentitySync();
  const stopAuthExpiredSync = startAuthExpiredSync();
  const stopWorkspaceEventHandlers = startWorkspaceEventHandlers();
  const stopGitEventHandlers = startGitEventHandlers();
  const stopPullRequestNotifications = startPullRequestNotifications();
  const stopAgentTaskRunSessions = startAgentTaskRunSessions();
  const stopAgentChatAdoption = startAgentChatAdoption();
  const stopAgentTerminalSessionSync = startAgentTerminalSessionSync();
  const stopNotificationEventHandlers = startNotificationEventHandlers();
  const stopTerminalSessionSync = startTerminalSessionSync();
  const stopAgentWorkspaceSync = startAgentWorkspaceSync();
  const stopSideQuestionSync = startSideQuestionSync();
  const stopPointSync = startPointSync();
  const stopSandboxSync = startSandboxSync();
  const stopFileSessionSync = startFileSessionSync();
  const stopDiffSessionSync = startDiffSessionSync();
  const stopBrowserSessionSync = startBrowserSessionSync();
  const stopBrowserAgentHost = startBrowserAgentHost();

  const stopLocalTaskEventHandlers = startLocalTaskEventHandlers();
  const stopAutomationEventHandlers = startAutomationEventHandlers();
  const stopSubscriptionUsageSync = startSubscriptionUsageSync();
  const stopWorkspaceListSync = startWorkspaceListSync();
  const stopWorkspaceTabSync = startWorkspaceTabSync();
  const stopFileTreeRevealSync = startFileTreeRevealSync();
  const stopActivationSync = startActivationSync();
  const stopWorkspaceStatusCleanup = startWorkspaceStatusCleanup();
  const stopClearSelectedUnread = startClearSelectedUnread();
  const stopGitLocalPromotion = startGitLocalPromotion();
  const stopTabSessionSync = startTabSessionSync(tabKinds);
  const stopScopeReload = startWorkspaceListReloadOnIdentityChange();
  const stopProgressingCountSync = startProgressingCountSync();

  return () => {
    stopBrowserAgentHost();
    stopLocalTaskEventHandlers();
    stopAutomationEventHandlers();
    stopSubscriptionUsageSync();
    stopWorkspaceListSync();
    stopWorkspaceTabSync();
    stopFileTreeRevealSync();
    stopActivationSync();
    stopWorkspaceStatusCleanup();
    stopClearSelectedUnread();
    stopGitLocalPromotion();
    stopTabSessionSync();
    stopScopeReload();
    stopProgressingCountSync();
    stopWorkspaceEventHandlers();
    stopGitEventHandlers();
    stopPullRequestNotifications();
    stopAgentTaskRunSessions();
    stopAgentChatAdoption();
    stopAgentTerminalSessionSync();
    stopNotificationEventHandlers();
    stopTerminalSessionSync();
    stopAgentWorkspaceSync();
    stopSideQuestionSync();
    stopPointSync();
    stopSandboxSync();
    stopFileSessionSync();
    stopDiffSessionSync();
    stopBrowserSessionSync();
    resetAgentStatuses();
    stopDaemonIdentitySync();
    stopAuthExpiredSync();
  };
}
