import { ToolSummaryBadge } from "@renderer/ui/agent/ToolBadges";
import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolRequestTabs } from "@renderer/ui/agent/ToolRequestTabs";
import { ToolArguments, ToolOutput, ToolSection } from "@renderer/ui/agent/ToolSection";
import { LuFolderPlus } from "react-icons/lu";
import { extractResultText } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized workspace_create tool-call card. */
export function WorkspaceCreateToolCard({ toolCall, result = null, isError, executionState }: AgentToolCallCardProps) {
  const resultText = extractResultText(result);

  const branch = typeof toolCall.arguments.branch === "string" ? toolCall.arguments.branch : "";
  const projectId =
    typeof toolCall.arguments.projectId === "string" && toolCall.arguments.projectId.length > 0
      ? toolCall.arguments.projectId
      : null;
  const sourceBranch =
    typeof toolCall.arguments.sourceBranch === "string" && toolCall.arguments.sourceBranch.length > 0
      ? toolCall.arguments.sourceBranch
      : null;
  const workspaceName =
    typeof toolCall.arguments.name === "string" && toolCall.arguments.name.length > 0 ? toolCall.arguments.name : null;
  const taskRunPrompt =
    typeof toolCall.arguments.taskRunPrompt === "string" && toolCall.arguments.taskRunPrompt.length > 0
      ? toolCall.arguments.taskRunPrompt
      : null;
  const agentKind =
    typeof toolCall.arguments.taskRunAgentKind === "string" ? toolCall.arguments.taskRunAgentKind : null;

  // Collapsed summary
  const summaryLabel = branch || "new workspace";
  const resultIndicator = isError ? "✗ Failed" : executionState === "succeeded" ? "✓ Created" : null;

  const suffix = (
    <>
      {projectId !== null && <ToolSummaryBadge label={projectId} color="primary.main" />}
      {sourceBranch !== null && <ToolSummaryBadge label={sourceBranch} color="text.secondary" />}
      {agentKind !== null && <ToolSummaryBadge label={agentKind} color="warning.main" />}
      {resultIndicator !== null && (
        <ToolSummaryBadge label={resultIndicator} color={isError ? "error.main" : "success.main"} />
      )}
    </>
  );
  const hasSuffix = projectId !== null || sourceBranch !== null || agentKind !== null || resultIndicator !== null;

  // Arguments for the expanded panel
  const argumentsEntries: [string, string][] = [
    ["branch", branch],
    ...(projectId ? [["projectId", projectId] as [string, string]] : []),
    ...(sourceBranch ? [["sourceBranch", sourceBranch] as [string, string]] : []),
    ...(workspaceName ? [["name", workspaceName] as [string, string]] : []),
    ...(taskRunPrompt ? [["taskRunPrompt", taskRunPrompt] as [string, string]] : []),
    ...(agentKind ? [["taskRunAgentKind", agentKind] as [string, string]] : []),
  ];

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary icon={<LuFolderPlus size={14} />} path={summaryLabel} suffix={hasSuffix ? suffix : null} />
      }
    >
      <ToolRequestTabs
        requestLabel="Arguments"
        request={
          <ToolSection label="arguments" testId="ws-create-arguments">
            <ToolArguments entries={argumentsEntries} />
          </ToolSection>
        }
        response={
          resultText ? (
            <ToolOutput text={resultText} isError={isError} label="response" testId="ws-create-response" />
          ) : null
        }
      />
    </ToolCard>
  );
}
