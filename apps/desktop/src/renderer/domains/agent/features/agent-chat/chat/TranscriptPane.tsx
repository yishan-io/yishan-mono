import { Box, Typography } from "@mui/material";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import type { AgentModel, AgentQueueState } from "../../../chat/agentChatTypes";
import { getContextTokens } from "../../../chat/transcript/rows";
import type { TranscriptRow } from "../../../chat/transcript/types";
import { agentChatStore } from "../../../state/agentChatStore";
import { thinkingLevelLabelKey } from "../../select-model/ThinkingLevelControl";
import { formatSupportedThinkingLevels } from "../../select-model/thinkingLevels";
import { formatTokenCount } from "../session/formatTokenCount";
import { AgentMessageList } from "../transcript/AgentMessageList";
import { useOpenSubagentSession } from "./useOpenSubagentSession";

const NO_ROWS: readonly TranscriptRow[] = [];
const EMPTY_QUEUE: AgentQueueState = { steering: [], followUp: [] };

type Props = {
  tabId: string;
  cwd: string;
  isActive: boolean;
  isReadOnlySubagentDetail: boolean;
  parentSessionId?: string;
};

type AgentChatSubagentDetailFooterProps = {
  model: AgentModel | null;
  contextTokens: number | undefined;
  thinkingLevel: string | null;
};

function AgentChatSubagentDetailFooter({ model, contextTokens, thinkingLevel }: AgentChatSubagentDetailFooterProps) {
  const { t } = useTranslation();
  const contextUsed = contextTokens;
  const contextLabel =
    typeof contextUsed === "number"
      ? `${formatTokenCount(contextUsed)}${model?.contextWindow ? ` / ${formatTokenCount(model.contextWindow)}` : ""} tokens`
      : t("agentChat.session.contextUnavailable");
  const modelLabel = model
    ? `${model.provider ? `${model.provider} / ` : ""}${model.name}`
    : t("agentChat.session.modelUnavailable");
  const thinkingLevelLabel = thinkingLevel !== null ? t(thinkingLevelLabelKey(thinkingLevel)) : undefined;
  const supportedLevelsLabel = model ? formatSupportedThinkingLevels(model) : undefined;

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

function TranscriptPane({ tabId, cwd, isActive, isReadOnlySubagentDetail, parentSessionId }: Props) {
  const { t } = useTranslation();
  const session = agentChatStore((state) => state.sessionsByTabId[tabId]);
  const rows = session?.rows ?? NO_ROWS;
  const sessionState = session?.state ?? "starting";
  const compactionReason = session?.compactionReason ?? null;
  const currentModel = session?.currentModel ?? null;
  const parentModel = agentChatStore((state) =>
    parentSessionId ? (state.sessionsByTabId[parentSessionId]?.currentModel ?? null) : null,
  );
  const queue = session?.queue ?? EMPTY_QUEUE;
  const footerModel = currentModel ?? parentModel;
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
        queuedMessages={isReadOnlySubagentDetail ? undefined : queue}
        showTip={!isReadOnlySubagentDetail}
        onOpenCompletedSubagent={openSubagentSession}
      />
      {isReadOnlySubagentDetail ? (
        <AgentChatSubagentDetailFooter
          model={footerModel}
          contextTokens={session && getContextTokens(session.messages)}
          thinkingLevel={thinkingLevel}
        />
      ) : null}
    </>
  );
}

/** Renders an agent session transcript and subagent-detail summary. */
export const MemoizedTranscriptPane = memo(TranscriptPane);
MemoizedTranscriptPane.displayName = "TranscriptPane";
