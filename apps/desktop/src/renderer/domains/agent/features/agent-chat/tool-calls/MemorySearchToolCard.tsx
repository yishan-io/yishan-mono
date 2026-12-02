import { Box, Typography } from "@mui/material";
import { ToolSummaryBadge } from "@renderer/ui/agent/ToolBadges";
import { ToolCard } from "@renderer/ui/agent/ToolCard";
import { ToolPathSummary } from "@renderer/ui/agent/ToolPathSummary";
import { ToolOutput } from "@renderer/ui/agent/ToolSection";
import { useMemo } from "react";
import { LuSearch } from "react-icons/lu";
import { DefaultToolCard } from "./DefaultToolCard";
import { extractResultText } from "./diff";
import { parseMemorySearchMatches } from "./memorySearch";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the specialized memory_search tool-call card. */
export function MemorySearchToolCard(props: AgentToolCallCardProps) {
  const { result = null, renderer, isError } = props;
  const memorySearchCount = typeof result?.details?.count === "number" ? result.details.count : null;
  const resultText = extractResultText(result);
  const memorySearchMatches = useMemo(() => parseMemorySearchMatches(resultText), [resultText]);

  if (renderer.kind !== "memorySearch") {
    return <DefaultToolCard {...props} />;
  }
  const memorySearchQuery = renderer.query;

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={<LuSearch size={14} />}
          path={memorySearchQuery}
          suffix={
            memorySearchCount !== null ? (
              <ToolSummaryBadge label={`${memorySearchCount} results`} color="info.main" />
            ) : null
          }
        />
      }
    >
      <ToolOutput text={resultText} isError={isError} label="results">
        {memorySearchMatches.length > 0 ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            {memorySearchMatches.map((match) => (
              <Box
                key={`${match.path}:${match.score}`}
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 0.5,
                  pb: 1,
                  borderBottom: 1,
                  borderColor: "divider",
                  "&:last-child": { pb: 0, borderBottom: 0 },
                }}
              >
                <Typography
                  variant="body2"
                  component="pre"
                  sx={{
                    fontFamily: "monospace",
                    fontSize: "0.75rem",
                    whiteSpace: "pre-wrap",
                    m: 0,
                    color: "text.primary",
                  }}
                >
                  {match.path}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                  }}
                >
                  rank {match.score.toFixed(3)}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    fontSize: "0.75rem",
                    whiteSpace: "pre-wrap",
                    color: "text.secondary",
                  }}
                >
                  {match.snippet}
                </Typography>
              </Box>
            ))}
          </Box>
        ) : undefined}
      </ToolOutput>
    </ToolCard>
  );
}
