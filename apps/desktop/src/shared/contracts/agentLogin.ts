/**
 * Events of the Yishan agent's subscription (OAuth) sign-in. The daemon side is
 * `apps/cli/internal/nativeagent/service/wire_login.go`. A sign-in belongs to
 * the connection that started it.
 */

/** The input a sign-in prompt asks for. */
type AgentLoginPromptKind = "select" | "manual_code" | "text" | "secret";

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
