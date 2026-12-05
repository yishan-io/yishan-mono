import { GrepToolCard } from "@renderer/ui/agent/tool-cards/GrepToolCard";
import { useMemo } from "react";
import { openGrepFileMatch, parseGrepMatchLines } from "./grep";
import { type AgentToolCallCardProps, getPathBaseName, getString } from "./toolCall";

/** A grep call whose matches open in the workspace. */
export function GrepToolCall({
  toolCall,
  result,
  workspacePath,
  isError,
  pattern,
  action,
}: AgentToolCallCardProps & { pattern: string; action?: string }) {
  const path = getString(toolCall.arguments, "path");
  const output = result?.text ?? "";
  const matches = useMemo(() => parseGrepMatchLines(output, path), [output, path]);

  return (
    <GrepToolCard
      action={action}
      pattern={pattern}
      scope={path ? getPathBaseName(path) : null}
      matches={matches}
      output={output}
      isError={isError}
      onOpenMatch={workspacePath ? (match) => openGrepFileMatch(match.filePath, workspacePath) : undefined}
    />
  );
}
