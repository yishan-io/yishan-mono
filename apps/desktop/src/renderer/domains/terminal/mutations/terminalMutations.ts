import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { terminalQueries } from "../queries/terminalQueries";

/** Ends a session's shell. The daemon's event then removes the session and its tab. */
export async function stopSession(sessionId: string): Promise<void> {
  await daemonClient.call("terminal.stop", { sessionId });
}

/** Ends the process that listens on a port. */
export async function killProcess(pid: number): Promise<void> {
  await daemonClient.call("terminal.killProcess", { pid });
  await rendererQueryClient.invalidateQueries({ queryKey: terminalQueries.ports().queryKey });
}
