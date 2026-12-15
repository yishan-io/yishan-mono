import { Box } from "@mui/material";
import type { VirtualItem } from "@tanstack/react-virtual";
import type { TranscriptRow } from "@yishan-io/core/agentChat";
import { memo } from "react";
import type { CompletedSubagentOpenTarget } from "../tool-calls/toolCall";
import { AgentTurn } from "./AgentTurn";
import { SubagentCompletionRow } from "./SubagentCompletionRow";
import { ToolResultMessageContent } from "./ToolResultMessageContent";
import { UserMessageRow } from "./UserMessageRow";

type VirtualTranscriptRowsProps = {
  rows: readonly TranscriptRow[];
  virtualMessages: VirtualItem[];
  totalSize: number;
  measureElement: (element: HTMLDivElement | null) => void;
  /** A row shown by a jump, marked for a moment. */
  highlightedRowId?: string | null;
  workspacePath?: string;
  onOpenCompletedSubagent?: (target: CompletedSubagentOpenTarget) => void | Promise<void>;
};

/** Places each transcript kind in the same measured virtual row without changing its payload. */
export function VirtualTranscriptRows({
  rows,
  virtualMessages,
  totalSize,
  measureElement,
  highlightedRowId,
  workspacePath,
  onOpenCompletedSubagent,
}: VirtualTranscriptRowsProps) {
  return (
    <Box sx={{ height: totalSize, position: "relative", width: "100%" }}>
      {virtualMessages.map((virtualMessage) => {
        const row = rows[virtualMessage.index];
        if (!row) return null;
        return (
          <Box
            key={virtualMessage.key}
            data-index={virtualMessage.index}
            data-message-id={row.id}
            data-highlighted={row.id === highlightedRowId || undefined}
            ref={measureElement}
            sx={{
              borderRadius: 1,
              transition: "background-color 600ms ease-out",
              "&[data-highlighted]": { bgcolor: "action.selected" },
            }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              transform: `translateY(${virtualMessage.start}px)`,
              width: "100%",
            }}
          >
            <TranscriptRowContent
              row={row}
              workspacePath={workspacePath}
              onOpenCompletedSubagent={onOpenCompletedSubagent}
            />
          </Box>
        );
      })}
    </Box>
  );
}

type TranscriptRowContentProps = Pick<VirtualTranscriptRowsProps, "workspacePath" | "onOpenCompletedSubagent"> & {
  row: TranscriptRow;
};

/** While an answer streams, only the row that shows it renders again. */
const TranscriptRowContent = memo(function TranscriptRowContent({ row, ...props }: TranscriptRowContentProps) {
  switch (row.kind) {
    case "user":
      // padding, not margin: the virtual list measures the row's box
      return (
        <Box sx={{ pb: 1 }}>
          <UserMessageRow row={row} />
        </Box>
      );
    case "completion":
      return (
        <SubagentCompletionRow completion={row.completion} onOpenCompletedSubagent={props.onOpenCompletedSubagent} />
      );
    case "toolResult":
      return <ToolResultMessageContent toolName={row.toolName} text={row.text} isError={row.isError} />;
    case "turn":
      return <AgentTurn turn={row} {...props} />;
  }
});
