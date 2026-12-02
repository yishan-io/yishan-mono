import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { TbWorldSearch } from "react-icons/tb";
import { ToolCard } from "../ToolCard";
import { ToolOutput } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  label: string;
  /** The fetched content, rendered. */
  children: ReactNode;
};

/** Fetched web pages. */
export function WebFetchToolCard({ label, output, isError, children }: Props) {
  return (
    <ToolCard
      isError={isError}
      summary={
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.75, minWidth: 0, flex: 1 }}>
          <Box
            component="span"
            aria-hidden
            sx={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              opacity: 0.8,
              mt: "1px",
            }}
          >
            <TbWorldSearch size={18} />
          </Box>
          <Typography variant="body2" sx={{ fontWeight: 600, flexShrink: 0 }}>
            Web Fetch:
          </Typography>
          <Typography
            variant="body2"
            component="pre"
            sx={{
              fontFamily: "monospace",
              fontSize: "0.75rem",
              whiteSpace: "pre-wrap",
              m: 0,
              minWidth: 0,
              flex: 1,
              color: "text.primary",
            }}
          >
            {label}
          </Typography>
        </Box>
      }
    >
      <ToolOutput text={output} isError={isError} label="fetched content">
        <Box sx={{ maxHeight: 320, overflowY: "auto" }}>{children}</Box>
      </ToolOutput>
    </ToolCard>
  );
}
