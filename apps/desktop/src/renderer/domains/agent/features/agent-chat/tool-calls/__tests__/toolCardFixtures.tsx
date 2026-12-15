import { buildToolCard } from "@yishan-io/core/agentChat";
import type { BackgroundCommandState, ToolCardModel } from "@yishan-io/core/agentChat";

// Test-only fixtures. Do not import from production code or export from an index.
import type { AgentContentBlock, AgentMessage } from "@renderer/domains/agent/chat/types";
import { toSubagentRuns } from "@renderer/domains/agent/chat/ysSubagentRuns";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { AgentToolCallCard } from "../AgentToolCallCard";
import type { AgentToolCallCardProps } from "../toolCall";

type ToolCardFixtureInput = {
  toolCall: Extract<AgentContentBlock, { type: "toolCall" }>;
  result?: AgentMessage;
  isTurnWorking?: boolean;
  background?: BackgroundCommandState;
};

/** Builds the card of a call from its messages; an Agent result that names its run reports that run. */
function buildToolCardFixture({
  toolCall,
  result,
  isTurnWorking = false,
  background,
}: ToolCardFixtureInput): ToolCardModel {
  const resultOfCall = result && { ...result, content: result.content ?? "", toolCallId: toolCall.id };
  const details = resultOfCall?.details;
  const runs =
    typeof details?.runId === "string" && typeof details.childSessionId === "string"
      ? Object.values(
          toSubagentRuns({
            [details.runId]: {
              runId: details.runId,
              childSessionId: details.childSessionId,
              role: String(details.role ?? toolCall.arguments.agent ?? "agent"),
              prompt: String(toolCall.arguments.prompt ?? ""),
              background: details.background === true,
              toolCallId: toolCall.id,
              status: String(details.status ?? "running"),
              startedAt: 0,
            },
          }),
        )
      : [];
  return buildToolCard({ call: toolCall, result: resultOfCall, reported: undefined, runs, background, isTurnWorking });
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
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <AgentToolCallCard
        {...buildToolCardFixture(input)}
        workspacePath={workspacePath}
        onOpenCompletedSubagent={onOpenCompletedSubagent}
      />
    </QueryClientProvider>
  );
}
