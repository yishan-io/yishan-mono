import { Box, CircularProgress, IconButton, Typography } from "@mui/material";
import { useDisplayPreference } from "@renderer/domains/preferences";
import { QueuedMessageList } from "@renderer/ui/agent/QueuedMessageList";
import type { TranscriptRow } from "@yishan-io/core/agentChat";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";
import type { AgentQueueState } from "../../../chat/types";
import { chatPreference } from "../../../queries/chatPreference";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "../chat/ContentLayout";
import type { CompletedSubagentOpenTarget } from "../tool-calls/toolCall";
import { EmptyState } from "./EmptyState";
import { VirtualTranscriptRows } from "./VirtualTranscriptRows";
import { useTranscriptJump } from "./useTranscriptJump";
import { useTranscriptScrollFollow } from "./useTranscriptScrollFollow";

type Props = {
  tabId: string;
  isActive: boolean;
  rows: readonly TranscriptRow[];
  workspacePath?: string;
  /** Progress text; set while the agent works. */
  workingLabel?: string;
  queuedMessages?: AgentQueueState;
  onOpenCompletedSubagent?: (target: CompletedSubagentOpenTarget) => void | Promise<void>;
  /** Shows a tip while the transcript is empty. */
  showTip?: boolean;
};

function AgentMessageListComponent({
  tabId,
  isActive,
  rows,
  workspacePath,
  workingLabel,
  queuedMessages,
  onOpenCompletedSubagent,
  showTip,
}: Props) {
  const { width } = useDisplayPreference(chatPreference);
  const queuedCount = (queuedMessages?.steering.length ?? 0) + (queuedMessages?.followUp.length ?? 0);
  const hasWorkingTurn = rows.some((row) => row.kind === "turn" && row.isWorking);
  const renderedItemCount = rows.length + (workingLabel && !hasWorkingTurn ? 1 : 0) + queuedCount;
  const { t } = useTranslation();
  const {
    scrollRef,
    bottomSentinelRef,
    virtualizer,
    virtualMessages,
    virtualMessageTotalSize,
    isScrollToBottomVisible,
    updateSavedScrollState,
    handleScrollToBottomClick,
  } = useTranscriptScrollFollow({ tabId, isActive, rows, renderedItemCount });
  const highlightedRowId = useTranscriptJump(tabId, rows, virtualizer);

  if (rows.length === 0 && queuedCount === 0) {
    return <EmptyState showTip={showTip} />;
  }

  return (
    <Box sx={{ flex: 1, minHeight: 0, position: "relative" }}>
      <Box
        ref={scrollRef}
        data-testid="agent-message-scroll-container"
        onScroll={updateSavedScrollState}
        sx={{
          height: "100%",
          width: "100%",
          overflowY: "auto",
          overflowX: "hidden",
          px: 2,
          py: 1,
        }}
      >
        <Box
          data-testid="agent-message-list-content"
          sx={{
            minHeight: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-start",
            gap: 1,
            ...(width === "fixed"
              ? {
                  maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX,
                  mx: "auto",
                  width: "100%",
                }
              : {}),
          }}
        >
          <VirtualTranscriptRows
            rows={rows}
            virtualMessages={virtualMessages}
            totalSize={virtualMessageTotalSize}
            measureElement={virtualizer.measureElement}
            highlightedRowId={highlightedRowId}
            workspacePath={workspacePath}
            onOpenCompletedSubagent={onOpenCompletedSubagent}
          />
          {workingLabel && !hasWorkingTurn && (
            <Box
              data-testid="agent-turn-working-indicator"
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 1,
                color: "text.secondary",
              }}
            >
              <CircularProgress size={14} thickness={5} />
              <Typography
                variant="caption"
                sx={{
                  color: "inherit",
                }}
              >
                {workingLabel}
              </Typography>
            </Box>
          )}
          {queuedMessages && (
            <QueuedMessageList steering={queuedMessages.steering} followUp={queuedMessages.followUp} />
          )}
          <Box ref={bottomSentinelRef} aria-hidden sx={{ height: 1, flexShrink: 0 }} />
        </Box>
      </Box>
      {isScrollToBottomVisible && rows.length > 0 && (
        <IconButton
          data-testid="scroll-to-bottom-button"
          aria-label={t("agentChat.scrollToBottom")}
          onClick={handleScrollToBottomClick}
          sx={{
            position: "absolute",
            bottom: 12,
            right: 12,
            zIndex: 1,
            backgroundColor: "background.paper",
            boxShadow: 2,
            "&:hover": {
              backgroundColor: "action.hover",
            },
          }}
        >
          <LuChevronDown size={16} />
        </IconButton>
      )}
    </Box>
  );
}

const MemoizedAgentMessageList = memo(AgentMessageListComponent);
MemoizedAgentMessageList.displayName = "AgentMessageList";

/** Renders the agent chat message list with preserved scroll state across tab switches. */
export const AgentMessageList = MemoizedAgentMessageList;
