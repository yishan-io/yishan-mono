import type { AgentSessionAgent } from "@yishan-io/core/daemon";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { agentSessionStore } from "../../state/agentSessionStore";
import { lookDeeperPrompt } from "./lookDeeperPrompt";

export type LookDeeperInput = {
  workspaceId: string;
  cwd: string;
  /** The agent of the new chat; omitted for the Yishan agent. */
  agent?: AgentSessionAgent;
  quote: SideQuestionQuote;
  question: string;
};

/**
 * Opens a new chat that may only read, which reads the code and answers the
 * question about the quoted lines. It is a chat of its own: its answer goes to
 * no other chat. Returns its session id.
 */
export function lookDeeper({ workspaceId, cwd, agent, quote, question }: LookDeeperInput): string {
  return agentSessionStore.getState().open({
    workspaceId,
    cwd,
    ...(agent === "claude" ? { agent } : {}),
    readOnly: true,
    initialPrompt: lookDeeperPrompt(quote, question),
  });
}
