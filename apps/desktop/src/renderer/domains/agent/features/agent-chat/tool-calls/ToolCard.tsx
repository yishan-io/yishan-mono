import { Box, Collapse } from "@mui/material";
import { type ReactNode, useState } from "react";
import { ToolCardShell, ToolSummaryPanel } from "./ToolCardShell";
import { ToolExpandableSummary } from "./ToolExpandableSummary";

type Props = {
  isError: boolean;
  /** The always visible row; a function when it looks different while open. */
  summary: ReactNode | ((open: boolean) => ReactNode);
  summaryTestId?: string;
  /** False when there is nothing to show below the summary. */
  expandable?: boolean;
  children: ReactNode;
};

/** A tool call: one summary row that expands to show the call's details. Closed at first. */
export function ToolCard({ isError, summary, summaryTestId, expandable = true, children }: Props) {
  const [open, setOpen] = useState(false);
  const summaryContent = typeof summary === "function" ? summary(open) : summary;

  return (
    <ToolCardShell isError={isError}>
      <ToolSummaryPanel>
        {expandable ? (
          <ToolExpandableSummary onToggle={() => setOpen(!open)} open={open} testId={summaryTestId}>
            {summaryContent}
          </ToolExpandableSummary>
        ) : (
          summaryContent
        )}
      </ToolSummaryPanel>
      <Collapse in={open}>
        <Box sx={{ bgcolor: "background.paper" }}>{children}</Box>
      </Collapse>
    </ToolCardShell>
  );
}
