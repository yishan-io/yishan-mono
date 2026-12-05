import { showToast } from "@renderer/toast/toastStore";
import type { AgentSessionListRolesResult } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { TFunction } from "i18next";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { listYsSubagentRoles, startYsSubagent } from "../../../runtime/ysSubagentCommands";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { parseSubagentCommand } from "./slashCommands";

/**
 * Runs a Yishan agent chat's subagent command (`/agent`, `/agents`) instead of
 * sending it. The returned function resolves null for a prompt that is not
 * one, else whether the composer may clear.
 */
export function useSubagentCommand(tabId: string): (prompt: string) => Promise<boolean | null> {
  const { t } = useTranslation();
  return useCallback(
    async (prompt) => {
      if (agentSessionStore.getState().sessions[tabId]?.agent !== "ys") return null;
      const command = parseSubagentCommand(prompt);
      const sessionId = agentChatStore.getState().sessionsByTabId[tabId]?.sessionId;
      if (!command || !sessionId) return null;
      try {
        if (command.kind === "usage") {
          showToast({ severity: "warning", message: t("agentChat.subagentCommands.usage") });
          return false;
        }
        if (command.kind === "list") {
          showToast({ severity: "success", ...describeRoles(await listYsSubagentRoles(), t) });
          return true;
        }
        // The run shows as a row from its events.
        await startYsSubagent(sessionId, command.role, command.prompt);
        return true;
      } catch (error) {
        showToast({
          severity: "error",
          title: t("agentChat.subagentCommands.startFailed"),
          message: getErrorMessage(error),
        });
        return false;
      }
    },
    [t, tabId],
  );
}

function describeRoles({ roles, problems }: AgentSessionListRolesResult, t: TFunction) {
  const lines = roles
    .filter((role) => !role.disabled)
    .map((role) => `${role.name} (${role.access}): ${role.description}`);
  if (problems.length > 0) lines.push(t("agentChat.subagentCommands.problems", { count: problems.length }));
  return {
    title: t("agentChat.subagentCommands.rolesTitle"),
    message: lines.join("\n") || t("agentChat.subagentCommands.noRoles"),
  };
}
