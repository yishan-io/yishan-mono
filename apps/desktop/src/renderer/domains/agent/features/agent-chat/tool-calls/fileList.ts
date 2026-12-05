import type { ToolRenderer } from "../../../chat/transcript/types";
import { getToolDisplayPath } from "./diff";
import { getString } from "./toolCall";

type FileListRenderer = Extract<ToolRenderer, { kind: "ls" | "find" }>;

/** Describes an ls or find call: the directory listed, or the pattern and where it was looked for. */
export function parseFileListCall(
  renderer: FileListRenderer,
  args: Readonly<Record<string, unknown>>,
  workspacePath?: string,
) {
  const path = getString(args, "path");
  const directory = path ? getToolDisplayPath(path, workspacePath) : null;
  if (renderer.kind === "ls") {
    return { operation: "ls" as const, title: directory ?? ".", scope: null };
  }
  return { operation: "find" as const, title: renderer.pattern, scope: directory === "." ? null : directory };
}
