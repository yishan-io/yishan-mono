import { daemonClient } from "@renderer/transport/daemon";
import { agentChatStore } from "../state/agentChatStore";

/** The permission modes a Claude Code chat offers, in menu order. */
export const CLAUDE_PERMISSION_MODES = ["default", "acceptEdits", "plan", "auto"] as const;

/** Switches a Claude Code chat's permission mode and shows the mode Claude reports. */
export async function setClaudePermissionMode(sessionId: string, mode: string): Promise<void> {
  const result = await daemonClient.call("agentSession.setPermissionMode", { sessionId, mode });
  agentChatStore.getState().setPermissionMode(sessionId, result.mode);
}
