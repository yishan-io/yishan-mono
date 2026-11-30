import {
  getPiSessionFile as getPiSessionFileProcedure,
  listActivePiSessions as listActivePiSessionsProcedure,
  listPiSessions as listPiSessionsProcedure,
} from "../daemon/daemonAgentProcedures";
import type * as Rpc from "../daemon/daemonAgentTypes";
import { agentSessionStore } from "../state/agentSessionStore";

/** Fetches past session summaries for the current working directory. */
export async function fetchSessionHistory(cwd: string): Promise<Rpc.PiSessionSummary[]> {
  return listPiSessionsProcedure({ cwd });
}

/** Resolves the transcript file path for one shown chat. Empty when no transcript exists yet. */
export async function fetchAgentSessionFilePath(sessionId: string): Promise<string> {
  const cwd = agentSessionStore.getState().sessions[sessionId]?.cwd;
  if (!cwd) return "";
  const result = await getPiSessionFileProcedure({ sessionId, cwd });
  return result.filePath;
}

/** Fetches live Pi sessions currently held by the daemon. */
export async function listActivePiSessions(): Promise<Rpc.PiActiveSessionSummary[]> {
  return listActivePiSessionsProcedure({});
}
