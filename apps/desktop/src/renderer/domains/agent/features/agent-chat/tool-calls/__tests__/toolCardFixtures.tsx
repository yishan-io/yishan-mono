// Test-only fixtures. Do not import from production code or export from an index.
import type { AgentContentBlock, AgentMessage } from "@renderer/domains/agent/chat/agentChatTypes";
import { collectSubagentRuns } from "@renderer/domains/agent/chat/transcript/subagentRuns";
import { buildToolCard } from "@renderer/domains/agent/chat/transcript/toolCard";
import type { ToolCardModel } from "@renderer/domains/agent/chat/transcript/types";
import { AgentToolCallCard } from "../AgentToolCallCard";
import type { AgentToolCallCardProps } from "../toolCall";

type ToolCardFixtureInput = {
  toolCall: Extract<AgentContentBlock, { type: "toolCall" }>;
  result?: AgentMessage;
  isTurnWorking?: boolean;
};

/** Builds the card of a call from its messages. */
function buildToolCardFixture({ toolCall, result, isTurnWorking = false }: ToolCardFixtureInput): ToolCardModel {
  const resultOfCall = result && { ...result, content: result.content ?? "", toolCallId: toolCall.id };
  const runs = Object.values(collectSubagentRuns(resultOfCall ? [resultOfCall] : [], null));
  return buildToolCard({ call: toolCall, result: resultOfCall, reported: undefined, runs, isTurnWorking });
}

/** Builds the card of a call that has no result yet. */
export function buildCallCard(
  name: string,
  args: Record<string, unknown> = {},
  reported?: ToolCardModel["executionState"],
): ToolCardModel {
  const call = { type: "toolCall", id: "call", name, arguments: args } as const;
  return buildToolCard({ call, result: undefined, reported, runs: [], isTurnWorking: false });
}

/** Renders the card of a call from its messages. */
export function ToolCardFixture({
  workspacePath,
  onOpenCompletedSubagent,
  ...input
}: ToolCardFixtureInput & Pick<AgentToolCallCardProps, "workspacePath" | "onOpenCompletedSubagent">) {
  return (
    <AgentToolCallCard
      {...buildToolCardFixture(input)}
      workspacePath={workspacePath}
      onOpenCompletedSubagent={onOpenCompletedSubagent}
    />
  );
}
