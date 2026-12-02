import { ToolSummaryBadge } from "@renderer/ui/agent/ToolBadges";
import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolOutput } from "@renderer/ui/agent/ToolSection";
import { useMemo } from "react";
import { LuLayoutGrid } from "react-icons/lu";
import { extractResultText } from "./diff";
import { parseWorkspaceListCount } from "./lsp";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized workspace_list tool-call card. */
export function WorkspaceListToolCard({ toolCall, result = null, isError }: AgentToolCallCardProps) {
  const resultText = extractResultText(result);
  const workspaceCount = useMemo(() => parseWorkspaceListCount(resultText), [resultText]);
  const countLabel =
    workspaceCount === null
      ? null
      : workspaceCount === 0
        ? "no workspaces"
        : `${workspaceCount} workspace${workspaceCount !== 1 ? "s" : ""}`;
  const projectId =
    typeof toolCall.arguments.projectId === "string" && toolCall.arguments.projectId.length > 0
      ? toolCall.arguments.projectId
      : null;

  // When result is available, show the count in the path; otherwise show the action.
  const summaryLabel = countLabel !== null ? countLabel : "list workspaces";

  const suffix = projectId !== null ? <ToolSummaryBadge label={projectId} color="primary.main" /> : null;

  return (
    <ToolCard
      isError={isError}
      summary={<ToolPathSummary icon={<LuLayoutGrid size={14} />} path={summaryLabel} suffix={suffix} />}
    >
      <ToolOutput text={resultText} isError={isError} label="workspaces" />
    </ToolCard>
  );
}
