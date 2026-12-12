import { getErrorMessage } from "@yishan-io/core";
import type { TFunction } from "i18next";

import { ThinkingLevelUnavailableError } from "@/agentChat/errors";
import { SessionExpiredError } from "@/auth/errors";
import { AutomationsUnavailableError } from "@/automations/errors";
import { CommitDiffUnavailableError } from "@/changes/errors";
import { NoNodeChosenError } from "@/connection/errors";
import { SocketOpenError } from "@/connection/openRelaySocket";
import { NodeOnlineError } from "@/nodes/errors";
import { TasksUnavailableError } from "@/tasks/errors";
import { ClaudeSessionInUseError } from "@/workspaces/errors";

/**
 * An error as the user reads it: the app's own errors in the chosen language; anything
 * else (the daemon's or the server's text) as it came.
 */
export function errorText(error: unknown, t: TFunction): string {
  if (error instanceof ThinkingLevelUnavailableError) return t("errors.thinkingLevelUnavailable");
  if (error instanceof SessionExpiredError) return t("errors.sessionExpired");
  if (error instanceof NoNodeChosenError) return t("errors.noNodeChosen");
  if (error instanceof NodeOnlineError) return t("errors.nodeOnline");
  if (error instanceof SocketOpenError) return t("errors.relayUnreachable");
  if (error instanceof TasksUnavailableError) return t("errors.tasksUnavailable");
  if (error instanceof AutomationsUnavailableError) return t("errors.automationsUnavailable");
  if (error instanceof ClaudeSessionInUseError) return t("errors.claudeSessionInUse");
  if (error instanceof CommitDiffUnavailableError) return t("errors.commitDiffUnavailable");
  return getErrorMessage(error);
}
