import { Box, Typography } from "@mui/material";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import { getContextTokens } from "@yishan-io/core/agentChat";
import type { TranscriptRow } from "@yishan-io/core/agentChat";
import { findThinkingLevelOption, getThinkingLevelOptions } from "@yishan-io/core/agentChat";
import type { AgentModel, AgentQueueState } from "../../../chat/types";
import { agentChatStore } from "../../../state/agentChatStore";
import { thinkingLevelText } from "../../select-model/ThinkingLevelControl";
import { formatTokenCount } from "../session/formatTokenCount";
import { AgentMessageList } from "../transcript/AgentMessageList";
import { useOpenSubagentSession } from "./useOpenSubagentSession";

const NO_ROWS: readonly TranscriptRow[] = [];
const EMPTY_QUEUE: AgentQueueState = { steering: [], followUp: [] };

type Props = {
  tabId: string;
  cwd: string;
  isActive: boolean;
  isReadOnly: boolean;
};

type ReadOnlyFooterProps = {
  model: AgentModel | null;
  contextTokens: number | undefined;
  thinkingLevel: string | null;
};

function ReadOnlyFooter({ model, contextTokens, thinkingLevel }: ReadOnlyFooterProps) {
  const { t } = useTranslation();
  const contextUsed = contextTokens;
  const contextLabel =
    typeof contextUsed === "number"
      ? `${formatTokenCount(contextUsed)}${model?.contextWindow ? ` / ${formatTokenCount(model.contextWindow)}` : ""} tokens`
      : t("agentChat.session.contextUnavailable");
  const modelLabel = model
    ? `${model.provider ? `${model.provider} / ` : ""}${model.name}`
    : t("agentChat.session.modelUnavailable");
  const thinkingOptions = getThinkingLevelOptions(model);
  const thinkingLevelLabel =
    thinkingLevel !== null
      ? thinkingLevelText(t, findThinkingLevelOption(thinkingOptions, thinkingLevel)?.label ?? thinkingLevel)
      : undefined;
  const supportedLevelsLabel = model
    ? thinkingOptions.map((option) => thinkingLevelText(t, option.label)).join(", ")
    : undefined;

  return (
    <Box
      sx={{ borderTop: 1, borderColor: "divider", px: 2, py: 0.75, display: "flex", gap: 2, color: "text.secondary" }}
    >
      <Typography variant="caption">{t("agentChat.session.model", { value: modelLabel })}</Typography>
      <Typography variant="caption">{t("agentChat.session.context", { value: contextLabel })}</Typography>
      {thinkingLevelLabel !== undefined ? (
        <Typography
          variant="caption"
          title={
            supportedLevelsLabel ? t("agentChat.thinkingLevel.supported", { levels: supportedLevelsLabel }) : undefined
          }
        >
          {t("agentChat.session.thinking", { value: thinkingLevelLabel })}
        </Typography>
      ) : null}
    </Box>
  );
}

function TranscriptPane({ tabId, cwd, isActive, isReadOnly }: Props) {
  const { t } = useTranslation();
  const session = agentChatStore((state) => state.sessionsByTabId[tabId]);
  const rows = session?.rows ?? NO_ROWS;
  const sessionState = session?.state ?? "starting";
  const compactionReason = session?.compactionReason ?? null;
  const currentModel = session?.currentModel ?? null;
  const queue = session?.queue ?? EMPTY_QUEUE;
  const thinkingLevel = session?.thinkingLevel ?? null;
  const openSubagentSession = useOpenSubagentSession(tabId);

  const workingLabel =
    sessionState === "compacting"
      ? t(`agentChat.compaction.${compactionReason ?? "generic"}`)
      : sessionState === "running"
        ? t("agentChat.turn.working")
        : undefined;

  return (
    <>
      <AgentMessageList
        tabId={tabId}
        isActive={isActive}
        rows={rows}
        workspacePath={cwd}
        workingLabel={workingLabel}
        queuedMessages={isReadOnly ? undefined : queue}
        showTip={!isReadOnly}
        onOpenCompletedSubagent={openSubagentSession}
      />
      {isReadOnly ? (
        <ReadOnlyFooter
          model={currentModel}
          contextTokens={session && getContextTokens(session.messages)}
          thinkingLevel={thinkingLevel}
        />
      ) : null}
    </>
  );
}

/** Renders an agent session transcript, and the session summary of a read-only view. */
export const MemoizedTranscriptPane = memo(TranscriptPane);
MemoizedTranscriptPane.displayName = "TranscriptPane";
