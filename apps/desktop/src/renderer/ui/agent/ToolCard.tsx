import { Box, Collapse } from "@mui/material";
import { type ReactNode, useState } from "react";
import { ToolCardShell, ToolFailedMark, ToolSummaryPanel } from "./ToolCardShell";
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
  const summaryRow = typeof summary === "function" ? summary(open) : summary;
  const summaryContent = isError ? (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0, flex: 1 }}>
      {summaryRow}
      <ToolFailedMark />
    </Box>
  ) : (
    summaryRow
  );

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
