import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuSearch } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  query: string;
  count: number | null;
  /** Shown in place of the plain output when there are any. */
  matches: { path: string; snippet: string; score: number }[];
};

/** A memory search and its matches. */
export function MemorySearchToolCard({ query, count, matches, output, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={<LuSearch size={14} />}
          path={query}
          suffix={
            count !== null ? (
              <ToolSummaryBadge label={t("agentChat.toolCard.resultCount", { count })} color="info.main" />
            ) : null
          }
        />
      }
    >
      <ToolOutput text={output} isError={isError} label={t("agentChat.toolCard.labels.results")}>
        {matches.length > 0 ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            {matches.map((match) => (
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
                  {t("agentChat.toolCard.rank")} {match.score.toFixed(3)}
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
