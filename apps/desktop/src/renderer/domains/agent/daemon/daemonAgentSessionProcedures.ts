import { request } from "@renderer/rpc";
import type { AgentLoginRespondInput } from "./daemonAgentLoginTypes";
import type {
  AgentCompactionResult,
  AgentModelInfo,
  AgentModelRef,
  AgentPromptDisposition,
  AgentProviderInfo,
  AgentSessionActive,
  AgentSessionAttachInput,
  AgentSessionAttachResult,
  AgentSessionCapabilities,
  AgentSessionGetMessagesInput,
  AgentSessionGetMessagesResult,
  AgentSessionPromptInput,
  AgentSessionSnapshot,
  AgentSessionStartInput,
  AgentSessionStats,
  AgentSessionSummary,
  AgentUiAnswer,
} from "./daemonAgentSessionTypes";

/**
 * agentSession.* procedure adapters: the Yishan agent's only contact with the
 * transport. Payload shapes are the wire contract in daemonAgentSessionTypes;
 * the daemon validates every request.
 */

/** Manual compaction calls a model; allow far longer than the default request timeout. */
const COMPACT_TIMEOUT_MS = 10 * 60 * 1000;

/** Reports the protocol versions the daemon speaks. */
export async function getAgentSessionCapabilities(): Promise<AgentSessionCapabilities> {
  return (await request("agentSession.capabilities")) as AgentSessionCapabilities;
}

/** Opens or resumes a session; the calling connection receives its events. */
export async function startAgentSession(input: AgentSessionStartInput): Promise<AgentSessionSnapshot> {
  return (await request("agentSession.start", input)) as AgentSessionSnapshot;
}

/** Rebinds this connection to an open session and replays the events after afterSeq. */
export async function attachAgentSession(input: AgentSessionAttachInput): Promise<AgentSessionAttachResult> {
  return (await request("agentSession.attach", input)) as AgentSessionAttachResult;
}

/** Stops a session; forced reports a tool that ignored cancellation. */
export async function stopAgentSession(input: { sessionId: string }): Promise<{ forced: boolean }> {
  return (await request("agentSession.stop", input)) as { forced: boolean };
}

/** Submits input; resolves once it is accepted, not when the turn ends. */
export async function promptAgentSession(
  input: AgentSessionPromptInput,
): Promise<{ disposition: AgentPromptDisposition }> {
  return (await request("agentSession.prompt", input)) as { disposition: AgentPromptDisposition };
}

/** Interrupts the running turn; the session stays open. */
export async function abortAgentSession(input: { sessionId: string }): Promise<void> {
  await request("agentSession.abort", input);
}

/** Runs manual compaction. */
export async function compactAgentSession(input: {
  sessionId: string;
  instructions?: string;
}): Promise<AgentCompactionResult> {
  return (await request("agentSession.compact", input, COMPACT_TIMEOUT_MS)) as AgentCompactionResult;
}

/** Pages the transcript backwards from beforeEntryId. */
export async function getAgentSessionMessages(
  input: AgentSessionGetMessagesInput,
): Promise<AgentSessionGetMessagesResult> {
  return (await request("agentSession.getMessages", input)) as AgentSessionGetMessagesResult;
}

/** Returns a session's snapshot. */
export async function getAgentSessionState(input: { sessionId: string }): Promise<AgentSessionSnapshot> {
  return (await request("agentSession.getState", input)) as AgentSessionSnapshot;
}

/** Switches a session's model. */
export async function setAgentSessionModel(input: { sessionId: string; model: AgentModelRef }): Promise<{
  model: AgentModelInfo;
}> {
  return (await request("agentSession.setModel", input)) as { model: AgentModelInfo };
}

/** Sets the reasoning effort; resolves with the level the model allows. */
export async function setAgentSessionThinkingLevel(input: { sessionId: string; level: string }): Promise<{
  level: string;
}> {
  return (await request("agentSession.setThinkingLevel", input)) as { level: string };
}

/** Returns a session's message and token counts. */
export async function getAgentSessionStats(input: { sessionId: string }): Promise<AgentSessionStats> {
  return (await request("agentSession.getStats", input)) as AgentSessionStats;
}

/** Answers a pending question. */
export async function respondAgentSessionUi(input: {
  sessionId: string;
  requestId: string;
  answer: AgentUiAnswer;
}): Promise<void> {
  await request("agentSession.respondUi", input);
}

/** Renames a session. */
export async function renameAgentSession(input: { sessionId: string; title: string }): Promise<void> {
  await request("agentSession.rename", input);
}

/** Lists a cwd's stored sessions, most recent first. */
export async function listAgentSessions(input: { cwd: string }): Promise<AgentSessionSummary[]> {
  const result = (await request("agentSession.listSessions", input)) as { sessions: AgentSessionSummary[] };
  return result.sessions;
}

/** Lists the open sessions, for recovery after a desktop restart. */
export async function listActiveAgentSessions(): Promise<AgentSessionActive[]> {
  const result = (await request("agentSession.listActive")) as { sessions: AgentSessionActive[] };
  return result.sessions;
}

/** Lists the models whose provider has credentials. */
export async function listAgentSessionModels(): Promise<AgentModelInfo[]> {
  const result = (await request("agentSession.listModels")) as { models: AgentModelInfo[] };
  return result.models;
}

/** Lists every known provider, configured ones first. */
export async function listAgentSessionProviders(): Promise<AgentProviderInfo[]> {
  const result = (await request("agentSession.listProviders")) as { providers: AgentProviderInfo[] };
  return result.providers;
}

/** Stores a provider's API key. */
export async function saveAgentSessionApiKey(input: {
  provider: string;
  key: string;
  env?: Record<string, string>;
}): Promise<void> {
  await request("agentSession.saveApiKey", input);
}

/** Deletes a provider's stored credential. */
export async function removeAgentSessionProvider(input: { provider: string }): Promise<void> {
  await request("agentSession.removeProvider", input);
}

/** Starts a provider's subscription sign-in; it reports through agent.login.event. */
export async function loginAgentSessionProvider(input: { provider: string }): Promise<{ loginId: string }> {
  return (await request("agentSession.login", input)) as { loginId: string };
}

/** Answers one prompt of a running sign-in. */
export async function respondAgentSessionLogin(input: AgentLoginRespondInput): Promise<void> {
  await request("agentSession.respondLogin", input);
}

/** Cancels a running sign-in. */
export async function cancelAgentSessionLogin(input: { loginId: string }): Promise<void> {
  await request("agentSession.cancelLogin", input);
}

/** One skill a Yishan agent session in a cwd loads. */
export type AgentSessionSkill = {
  name: string;
  description: string;
  path: string;
  scope: "project" | "user";
  modelInvocable: boolean;
};

/** Lists the skills a session in cwd loads: project .agents/skills, then the user's. */
export async function listAgentSessionSkills(input: { cwd: string }): Promise<AgentSessionSkill[]> {
  const result = (await request("agentSession.listSkills", input)) as { skills: AgentSessionSkill[] };
  return result.skills;
}
