import type { ToolBadge } from "@renderer/ui/agent/tool-cards/types";
import type { ToolCardModel } from "../../../chat/transcript/presentation.types";

/** Parses the workspace count from a workspace_list tool result. */
export function parseWorkspaceListCount(resultText: string): number | null {
  if (!resultText.trim()) {
    return null;
  }

  if (resultText.trim().startsWith("No workspaces")) {
    return 0;
  }

  try {
    const parsed = JSON.parse(resultText);
    if (Array.isArray(parsed)) {
      return parsed.length;
    }
  } catch {
    // not parseable JSON
  }

  return null;
}

/** Summary of a workspace_list call: the count once it is known. */
export function getWorkspaceListLabel(resultText: string): string {
  const count = parseWorkspaceListCount(resultText);
  if (count === null) return "list workspaces";
  if (count === 0) return "no workspaces";
  return `${count} workspace${count !== 1 ? "s" : ""}`;
}

/** Returns a string argument, or null when it is missing or empty. */
export function getStringArgument(args: Readonly<Record<string, unknown>>, name: string): string | null {
  const value = args[name];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Describes a workspace_create call from its arguments and execution state. */
export function parseWorkspaceCreateCall({ toolCall, executionState, isError }: ToolCardModel) {
  const get = (name: string) => getStringArgument(toolCall.arguments, name);
  const badge = (label: string | null, color: string): ToolBadge[] => (label === null ? [] : [{ label, color }]);
  const outcome = isError ? "✗ Failed" : executionState === "succeeded" ? "✓ Created" : null;
  const args: [string, string][] = [["branch", get("branch") ?? ""]];
  for (const name of ["projectId", "sourceBranch", "name", "taskRunPrompt", "taskRunAgentKind"]) {
    const value = get(name);
    if (value) args.push([name, value]);
  }

  return {
    label: get("branch") ?? "new workspace",
    badges: [
      ...badge(get("projectId"), "primary.main"),
      ...badge(get("sourceBranch"), "text.secondary"),
      ...badge(get("taskRunAgentKind"), "warning.main"),
      ...badge(outcome, isError ? "error.main" : "success.main"),
    ],
    args,
  };
}
