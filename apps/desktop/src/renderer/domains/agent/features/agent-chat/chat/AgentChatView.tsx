import { Alert, Box, CircularProgress, Typography } from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { respondToAgentExtensionUiRequest } from "../../../commands/agentChatCommands";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { setAgentChatStreamTabVisible } from "../../../subscriptions/agentChatPiEventShared";

import { AgentChatComposerPane } from "./AgentChatComposerPane";
import { AgentChatContentLayout } from "./AgentChatContentLayout";
import { AgentChatEndedNotice } from "./AgentChatEndedNotice";
import { MemoizedAgentChatTranscriptPane } from "./AgentChatTranscriptPane";
import { AgentPendingUiPrompt } from "./AgentPendingUiPrompt";
import { AGENT_CHAT_TIP_KEYS, AGENT_CHAT_TIP_PREFIX_KEY } from "./agentChatTipCatalog";
import { useAgentChatSessionLifecycle } from "./useAgentChatSessionLifecycle";
import { useAgentChatViewed } from "./useAgentChatViewed";

type AgentChatViewProps = {
  /** The chat's Pi session id; the chat itself comes from the agent session store. */
  sessionId: string;
  isActive?: boolean;
};

function AgentChatViewComponent({ sessionId: tabId, isActive = true }: AgentChatViewProps) {
  const chat = agentSessionStore((state) => state.sessions[tabId]);
  if (!chat) return null;
  return (
    <AgentChatBody
      tabId={tabId}
      workspaceId={chat.workspaceId}
      cwd={chat.cwd}
      isReadOnlySubagentDetail={chat.view === "subagent"}
      isEnded={chat.status === "ended"}
      isFresh={Boolean(chat.fresh)}
      parentSessionId={chat.parentSessionId}
      isActive={isActive}
    />
  );
}

type AgentChatBodyProps = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  isReadOnlySubagentDetail: boolean;
  isEnded: boolean;
  /** The chat was never started when its view mounted: it has no history to wait for. */
  isFresh: boolean;
  parentSessionId: string | undefined;
  isActive: boolean;
};

function AgentChatBody({
  tabId,
  workspaceId,
  cwd,
  isReadOnlySubagentDetail,
  isEnded,
  isFresh,
  parentSessionId,
  isActive,
}: AgentChatBodyProps) {
  const { t } = useTranslation();
  const [startedFresh] = useState(isFresh);
  const session = agentChatStore((state) => state.sessionsByTabId[tabId]);
  const hasSession = Boolean(session);
  const sessionState = session?.state ?? (hasSession ? "idle" : "starting");
  const messageCount = session?.messages.length ?? 0;
  const hasLoadedMessages = session?.hasLoadedMessages ?? false;
  const hasLoadedModels = session?.hasLoadedModels ?? false;
  const hasLoadedState = session?.hasLoadedState ?? false;
  const error = session?.error ?? null;
  const turnError = session?.turnError ?? null;
  const pendingUiRequest = session?.pendingUiRequest ?? null;
  const pendingUiAutoResponse = session?.pendingUiAutoResponse ?? null;
  const liveSessionId = session?.sessionId ?? null;
  const isInitialHistoryLoadPending =
    !startedFresh && (!hasSession || !hasLoadedMessages || !hasLoadedModels || !hasLoadedState);
  const isReadyForAutoFocus = hasLoadedMessages && hasLoadedModels && hasLoadedState;

  const emptyHelpLines = useMemo(() => AGENT_CHAT_TIP_KEYS.map((key) => t(key)), [t]);
  const emptyHelpPrefix = t(AGENT_CHAT_TIP_PREFIX_KEY);

  useAgentChatSessionLifecycle(tabId);
  useAgentChatViewed(tabId, isActive);

  useEffect(() => {
    setAgentChatStreamTabVisible(tabId, isActive);
  }, [isActive, tabId]);

  const handlePendingUiCancel = useCallback(async () => {
    if (!liveSessionId || !pendingUiRequest) {
      return;
    }

    agentChatStore.getState().clearPendingUiAutoResponse(tabId);

    await respondToAgentExtensionUiRequest({
      tabId,
      sessionId: liveSessionId,
      requestId: pendingUiRequest.id,
      cancelled: true,
    });
  }, [liveSessionId, pendingUiRequest, tabId]);

  const handlePendingUiConfirm = useCallback(
    async (input: { value?: string; confirmed?: boolean }) => {
      if (!liveSessionId || !pendingUiRequest) {
        return;
      }

      await respondToAgentExtensionUiRequest({
        tabId,
        sessionId: liveSessionId,
        requestId: pendingUiRequest.id,
        value: input.value,
        confirmed: input.confirmed,
      });
    },
    [liveSessionId, pendingUiRequest, tabId],
  );

  const handlePendingUiSelectCustomResponse = useCallback(
    async (value: string) => {
      if (!liveSessionId || !pendingUiRequest || pendingUiRequest.method !== "select") {
        return;
      }

      agentChatStore.getState().setPendingUiAutoResponse(tabId, {
        sourceRequestId: pendingUiRequest.id,
        targetMethod: "input",
        value,
      });

      await respondToAgentExtensionUiRequest({
        tabId,
        sessionId: liveSessionId,
        requestId: pendingUiRequest.id,
        value: "__ask_user_freeform__",
      });
    },
    [liveSessionId, pendingUiRequest, tabId],
  );

  useEffect(() => {
    if (!liveSessionId || !pendingUiRequest || !pendingUiAutoResponse) {
      return;
    }

    if (pendingUiRequest.id === pendingUiAutoResponse.sourceRequestId) {
      return;
    }

    if (pendingUiRequest.method !== pendingUiAutoResponse.targetMethod) {
      agentChatStore.getState().clearPendingUiAutoResponse(tabId);
      return;
    }

    void (async () => {
      try {
        await respondToAgentExtensionUiRequest({
          tabId,
          sessionId: liveSessionId,
          requestId: pendingUiRequest.id,
          value: pendingUiAutoResponse.value,
        });
        agentChatStore.getState().clearPendingUiAutoResponse(tabId);
      } catch (error) {
        agentChatStore.getState().clearPendingUiAutoResponse(tabId);
        agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
      }
    })();
  }, [liveSessionId, pendingUiAutoResponse, pendingUiRequest, tabId]);

  if (isInitialHistoryLoadPending && sessionState !== "error") {
    return (
      <AgentChatContentLayout>
        <Box sx={{ p: 2, display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
          <CircularProgress size={24} />
        </Box>
      </AgentChatContentLayout>
    );
  }

  if (!hasSession) {
    return (
      <AgentChatContentLayout>
        <Box sx={{ p: 2, display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
          <Typography
            sx={{
              color: "text.secondary",
            }}
          >
            Starting agent session…
          </Typography>
        </Box>
      </AgentChatContentLayout>
    );
  }

  if (sessionState === "error") {
    return (
      <AgentChatContentLayout>
        <Box
          sx={{
            p: 2,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            gap: 1,
          }}
        >
          <Typography
            variant="body2"
            sx={{
              color: "error.main",
            }}
          >
            Failed to start agent session.
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              maxWidth: 400,
              textAlign: "center",
            }}
          >
            {error}
          </Typography>
        </Box>
      </AgentChatContentLayout>
    );
  }

  return (
    <AgentChatContentLayout>
      <MemoizedAgentChatTranscriptPane
        tabId={tabId}
        cwd={cwd}
        isActive={isActive}
        isReadOnlySubagentDetail={isReadOnlySubagentDetail}
        parentSessionId={parentSessionId}
        emptyHelpLines={isReadOnlySubagentDetail ? undefined : emptyHelpLines}
        emptyHelpPrefix={isReadOnlySubagentDetail ? undefined : emptyHelpPrefix}
      />
      {turnError ? (
        <Box sx={{ px: 2, pb: 1 }}>
          <Alert severity="error" variant="outlined">
            {turnError}
          </Alert>
        </Box>
      ) : null}
      {isEnded ? (
        <AgentChatEndedNotice sessionId={tabId} />
      ) : !isReadOnlySubagentDetail ? (
        pendingUiRequest ? (
          <AgentPendingUiPrompt
            request={pendingUiRequest}
            onCancel={handlePendingUiCancel}
            onConfirm={handlePendingUiConfirm}
            onSelectCustomResponse={handlePendingUiSelectCustomResponse}
          />
        ) : (
          <AgentChatComposerPane
            tabId={tabId}
            workspaceId={workspaceId}
            cwd={cwd}
            isActive={isActive}
            isReadyForAutoFocus={isReadyForAutoFocus}
          />
        )
      ) : null}
    </AgentChatContentLayout>
  );
}

const MemoizedAgentChatView = memo(AgentChatViewComponent);
MemoizedAgentChatView.displayName = "AgentChatView";

/** Full agent chat tab: transcript, composer, and model controls. */
export const AgentChatView = MemoizedAgentChatView;

import { agentChatStore } from "../../../state/agentChatStore";
