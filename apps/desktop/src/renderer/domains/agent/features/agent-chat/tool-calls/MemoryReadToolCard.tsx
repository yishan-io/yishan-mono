import { LuBookOpen } from "react-icons/lu";
import { DefaultToolCard } from "./DefaultToolCard";
import { ToolCard } from "./ToolCard";
import { ToolPathSummary } from "./ToolPathSummary";
import { ToolOutput } from "./ToolSection";
import { extractResultText } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized memory_read tool-call card. */
export function MemoryReadToolCard(props: AgentToolCallCardProps) {
  const { result = null, renderer, isError } = props;
  const resultText = extractResultText(result);

  if (renderer.kind !== "memoryRead") {
    return <DefaultToolCard {...props} />;
  }
  const memoryReadPath = renderer.path;

  return (
    <ToolCard isError={isError} summary={<ToolPathSummary icon={<LuBookOpen size={14} />} path={memoryReadPath} />}>
      <ToolOutput text={resultText} isError={isError} label="contents" />
    </ToolCard>
  );
}
