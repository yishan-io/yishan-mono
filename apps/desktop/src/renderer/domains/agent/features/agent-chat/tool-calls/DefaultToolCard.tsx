import { Box, Collapse, Typography } from "@mui/material";
import { ToolCardShell, ToolDefaultHeader, ToolSummaryPanel } from "@renderer/ui/agent/ToolCardShell";
import { ToolOutput, ToolText } from "@renderer/ui/agent/ToolSection";
import { useState } from "react";
import { extractResultText } from "./diff";
import type { AgentToolCallCardProps } from "./summary";

/** Renders the fallback tool-call card for unsupported tool types. */
export function DefaultToolCard({ toolCall, result = null, isError }: AgentToolCallCardProps) {
  const [open, setOpen] = useState(false);
  const argsStr = JSON.stringify(toolCall.arguments, null, 2);
  const resultText = extractResultText(result);

  return (
    <ToolCardShell isError={isError} outlined>
      <ToolDefaultHeader toolName={toolCall.name} isError={isError} onToggle={() => setOpen(!open)} open={open} />
      <ToolSummaryPanel>
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.5 }}>
          arguments
        </Typography>
        <ToolText>{argsStr}</ToolText>
      </ToolSummaryPanel>
      <Collapse in={open}>
        <Box sx={{ bgcolor: "background.paper" }}>
          <ToolOutput text={resultText} isError={isError} />
        </Box>
      </Collapse>
    </ToolCardShell>
  );
}
