import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolOutput } from "@renderer/ui/agent/ToolSection";
import { LuSquareTerminal } from "react-icons/lu";
import { DefaultToolCard } from "./DefaultToolCard";
import { extractResultText } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized bash tool-call card. */
export function BashToolCard(props: AgentToolCallCardProps) {
  const { result = null, renderer, isError } = props;
  const resultText = extractResultText(result);

  if (renderer.kind !== "bash") {
    return <DefaultToolCard {...props} />;
  }
  const command = renderer.command;

  return (
    <ToolCard
      isError={isError}
      summary={(open) => <ToolPathSummary icon={<LuSquareTerminal size={14} />} path={command} wrap={open} />}
    >
      <ToolOutput text={resultText} isError={isError} />
    </ToolCard>
  );
}
