import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolOutput } from "@renderer/ui/agent/ToolSection";
import { LuFolderX } from "react-icons/lu";
import { extractResultText } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized workspace_close tool-call card. */
export function WorkspaceCloseToolCard({ toolCall, result = null, isError }: AgentToolCallCardProps) {
  const resultText = extractResultText(result);
  const workspaceId = typeof toolCall.arguments.workspaceId === "string" ? toolCall.arguments.workspaceId : "workspace";

  return (
    <ToolCard isError={isError} summary={<ToolPathSummary icon={<LuFolderX size={14} />} path={workspaceId} />}>
      <ToolOutput text={resultText} isError={isError} label="workspace" />
    </ToolCard>
  );
}
