import { McpToolCard } from "@renderer/ui/agent/tool-cards/McpToolCard";
import { getMcpServerLabel } from "@yishan-io/core/agentChat";
import { useMemo } from "react";
import { formatMcpOutput, parseMcpCall } from "./mcp";
import type { AgentToolCallCardProps } from "./toolCall";

type Props = Pick<AgentToolCallCardProps, "toolCall" | "result" | "isError"> & {
  server: string;
  tool: string;
};

/** A call to an MCP server's tool. */
export function McpToolCall({ server, tool, toolCall, result, isError }: Props) {
  const text = result?.text ?? "";
  const output = useMemo(() => formatMcpOutput(text), [text]);
  const call = useMemo(() => parseMcpCall(tool, toolCall.arguments), [tool, toolCall.arguments]);
  return <McpToolCard server={getMcpServerLabel(server)} {...call} output={output} isError={isError} />;
}
