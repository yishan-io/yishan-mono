import { daemonClient } from "@renderer/transport/daemon";

/**
 * Stops a shell command a Claude Code chat runs in the background, as Claude's TaskStop does. The end arrives as
 * the command's event; a refused stop throws.
 */
export async function stopBackgroundCommand(sessionId: string, taskId: string): Promise<void> {
  await daemonClient.call("agentSession.stopBackgroundCommand", { sessionId, taskId });
}
