import { Box, Typography } from "@mui/material";
import { LuSearch } from "react-icons/lu";
import { ToolSummaryBadge } from "../ToolBadges";
import { ToolCard } from "../ToolCard";
import { ToolPathSummary } from "../ToolPathSummary";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type GrepMatch = { filePath: string; fileName: string; lineNumber: number; preview: string };

type Props = ToolResultProps & {
  pattern: string;
  /** File or directory name the search was limited to. */
  scope: string | null;
  /** Shown in place of the plain output when there are any. */
  matches: GrepMatch[];
  onOpenMatch?: (match: GrepMatch) => void;
};

/** A text search and its matching lines. */
export function GrepToolCard({ pattern, scope, matches, output, isError, onOpenMatch }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={
        <ToolPathSummary
          icon={<LuSearch size={14} />}
          path={pattern}
          suffix={scope ? <ToolSummaryBadge label={scope} color="info.main" /> : null}
        />
      }
    >
      <ToolOutput text={output} isError={isError}>
        {matches.length > 0 ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            {matches.map((match) => {
              const rowLabel = `${match.fileName}:${match.lineNumber}: ${match.preview}`;
              return onOpenMatch ? (
                <Box
                  key={`${match.filePath}:${match.lineNumber}:${match.preview}`}
                  component="button"
                  type="button"
                  onClick={() => {
                    onOpenMatch(match);
                  }}
                  sx={{
                    border: 0,
                    p: 0,
                    m: 0,
                    bgcolor: "transparent",
                    textAlign: "left",
                    color: "info.main",
                    cursor: "pointer",
                    fontFamily: "monospace",
                    fontSize: "0.75rem",
                  }}
                >
                  {rowLabel}
                </Box>
              ) : (
                <Typography
                  key={`${match.filePath}:${match.lineNumber}:${match.preview}`}
                  variant="body2"
                  component="pre"
                  sx={{
                    fontFamily: "monospace",
                    fontSize: "0.75rem",
                    whiteSpace: "pre-wrap",
                    m: 0,
                  }}
                >
                  {rowLabel}
                </Typography>
              );
            })}
          </Box>
        ) : undefined}
      </ToolOutput>
    </ToolCard>
  );
}
