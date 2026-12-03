import type { ToolCardModel } from "../../../chat/transcript/presentation.types";

/** Target of one completed subagent open action. */
export type CompletedSubagentOpenTarget = {
  agentId?: string;
  childSessionId: string;
  title: string;
};

/** Shared props for one rendered agent tool-call card. */
export type AgentToolCallCardProps = ToolCardModel & {
  workspacePath?: string;
  onOpenCompletedSubagent?: (target: CompletedSubagentOpenTarget) => void | Promise<void>;
};

/** A string from a call's arguments or result details; null when it is missing or empty. */
export function getString(values: Readonly<Record<string, unknown>> | undefined, name: string): string | null {
  const value = values?.[name];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Returns the final path segment for compact labels. */
export function getPathBaseName(filePath: string): string {
  const normalizedPath = filePath.trim().replace(/[\\/]+$/, "");
  if (normalizedPath.length === 0) {
    return filePath;
  }

  const pathSegments = normalizedPath.split(/[\\/]/);
  return pathSegments[pathSegments.length - 1] ?? filePath;
}
