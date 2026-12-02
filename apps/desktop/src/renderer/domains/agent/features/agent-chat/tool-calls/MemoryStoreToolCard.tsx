import { ToolSummaryBadge } from "@renderer/ui/agent/ToolBadges";
import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolOutput } from "@renderer/ui/agent/ToolSection";
import { LuDatabase } from "react-icons/lu";
import { extractResultText, getPathBaseName } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

const MEMORY_STORE_PREFIX = "Stored memory entry in ";

/** Renders the specialized memory_store tool-call card. */
export function MemoryStoreToolCard({ toolCall, result = null, isError }: AgentToolCallCardProps) {
  const resultText = extractResultText(result);
  const memoryStoreSection =
    typeof result?.details?.section === "string"
      ? result.details.section
      : typeof toolCall.arguments.section === "string"
        ? toolCall.arguments.section
        : null;
  const memoryStoreFilePath =
    typeof result?.details?.path === "string"
      ? result.details.path
      : resultText.startsWith(MEMORY_STORE_PREFIX)
        ? resultText.slice(MEMORY_STORE_PREFIX.length).trim()
        : null;
  const memoryStoreFileLabel = memoryStoreFilePath ? getPathBaseName(memoryStoreFilePath) : "MEMORY.md";

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={<LuDatabase size={14} />}
          path={memoryStoreFileLabel}
          suffix={memoryStoreSection ? <ToolSummaryBadge label={memoryStoreSection} color="secondary.main" /> : null}
        />
      }
    >
      <ToolOutput text={resultText} isError={isError} />
    </ToolCard>
  );
}
