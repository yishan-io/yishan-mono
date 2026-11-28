/**
 * Wire types of the Yishan agent's subscription (OAuth) sign-in:
 * agentSession.login / respondLogin / cancelLogin and the agent.login.event
 * topic. A sign-in belongs to the connection that started it.
 */

/** Frontend event topic of sign-in events. */
export const AGENT_LOGIN_EVENT_TOPIC = "agent.login.event";

/** The input a sign-in prompt asks for. */
export type AgentLoginPromptKind = "select" | "manual_code" | "text" | "secret";

/** One sign-in event. */
export type AgentLoginEvent =
  | { type: "auth_url"; url: string; instructions?: string }
  | { type: "device_code"; userCode: string; verificationUri: string; expiresInSeconds?: number }
  | { type: "progress"; message: string }
  | { type: "info"; message: string; links?: { url: string; label?: string }[] }
  | {
      type: "prompt";
      promptId: string;
      kind: AgentLoginPromptKind;
      message: string;
      placeholder?: string;
      options?: { id: string; label: string; description?: string }[];
    }
  | { type: "prompt_end"; promptId: string }
  | { type: "done" }
  | { type: "failed"; reason: "cancelled" | "timeout" | "failed"; message?: string };

/** agent.login.event payload. */
export type AgentLoginEventEnvelope = { loginId: string; provider: string; event: AgentLoginEvent };

/** agentSession.respondLogin params; value is an option id for a select prompt. */
export type AgentLoginRespondInput = { loginId: string; promptId: string; value?: string; cancelled?: boolean };
