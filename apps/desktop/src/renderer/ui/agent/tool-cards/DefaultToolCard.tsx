import { Box, Collapse, Typography } from "@mui/material";
import { useState } from "react";
import { ToolCardShell, ToolDefaultHeader, ToolSummaryPanel } from "../ToolCardShell";
import { ToolOutput, ToolText } from "../ToolSection";
import type { ToolResultProps } from "./types";

type Props = ToolResultProps & {
  name: string;
  /** Formatted arguments. */
  args: string;
};

/** Any tool call without a card of its own. */
export function DefaultToolCard({ name, args, output, isError }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <ToolCardShell isError={isError} outlined>
      <ToolDefaultHeader toolName={name} isError={isError} onToggle={() => setOpen(!open)} open={open} />
      <ToolSummaryPanel>
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.5 }}>
          arguments
        </Typography>
        <ToolText>{args}</ToolText>
      </ToolSummaryPanel>
      <Collapse in={open}>
        <Box sx={{ bgcolor: "background.paper" }}>
          <ToolOutput text={output} isError={isError} />
        </Box>
      </Collapse>
    </ToolCardShell>
  );
}
