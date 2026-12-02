import { LuFolderSearch } from "react-icons/lu";
import { ToolCard } from "./ToolCard";
import { ToolPathSummary } from "./ToolPathSummary";
import { ToolOutput } from "./ToolSection";
import { extractResultText } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized workspace_find tool-call card. */
export function WorkspaceFindToolCard({ toolCall, result = null, isError }: AgentToolCallCardProps) {
  const resultText = extractResultText(result);
  const workspaceId = typeof toolCall.arguments.workspaceId === "string" ? toolCall.arguments.workspaceId : "workspace";

  return (
    <ToolCard isError={isError} summary={<ToolPathSummary icon={<LuFolderSearch size={14} />} path={workspaceId} />}>
      <ToolOutput text={resultText} isError={isError} label="workspace" />
    </ToolCard>
  );
}
