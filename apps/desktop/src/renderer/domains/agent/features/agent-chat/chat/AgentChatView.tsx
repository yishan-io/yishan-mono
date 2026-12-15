import { Alert, Box, Typography } from "@mui/material";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { memo, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { setAgentChatStreamTabVisible } from "../../../runtime/agentChatStreamBuffer";
import { agentSessionStore } from "../../../state/agentSessionStore";

import { SideQuestionLayout } from "../side-questions/SideQuestionLayout";
import { AgentPendingUiPrompt } from "./AgentPendingUiPrompt";
import { ChatBlockedEntries } from "./ChatBlockedEntries";
import { ComposerPane } from "./ComposerPane";
import { ContentLayout } from "./ContentLayout";
import { EndedNotice } from "./EndedNotice";
import { QuestionSetPrompt } from "./QuestionSetPrompt";
import { ReadOnlyNotice } from "./ReadOnlyNotice";
import { MemoizedTranscriptPane } from "./TranscriptPane";
import { useInitialPrompt } from "./useInitialPrompt";
import { useMarkViewed } from "./useMarkViewed";
import { useSessionLifecycle } from "./useSessionLifecycle";

type AgentChatViewProps = {
  /** The chat's session id; the chat itself comes from the agent session store. */
  sessionId: string;
  isActive?: boolean;
};

function AgentChatViewComponent({ sessionId: tabId, isActive = true }: AgentChatViewProps) {
  const chat = agentSessionStore((state) => state.sessions[tabId]);
  // A Claude Code sub-agent's view takes no input: Claude starts and ends its sub-agents itself.
  const takesNoPrompt = agentChatStore(
    (state) => state.sessionsByTabId[tabId]?.unsupportedMethods.includes("agentSession.prompt") ?? false,
  );
  if (!chat) return null;
  return (
    <AgentChatBody
      tabId={tabId}
      workspaceId={chat.workspaceId}
      agent={chat.agent === "claude" ? "claude" : "ys"}
      // Only the user's own chats have points; a sub-agent's is part of its parent's.
      hasPoints={chat.view === "full"}
      cwd={chat.cwd}
      // A Yishan subagent's view takes input: it steers the run, or gives the subagent more work.
      // A scheduled job's run takes none.
      isReadOnly={chat.view === "scheduled" || takesNoPrompt}
      isEnded={chat.status === "ended"}
      isFresh={Boolean(chat.fresh)}
      isActive={isActive}
    />
  );
}

type AgentChatBodyProps = {
  tabId: string;
  workspaceId: string;
  agent: "ys" | "claude";
  hasPoints: boolean;
  cwd: string;
  isReadOnly: boolean;
  isEnded: boolean;
  /** The chat was never started when its view mounted: it has no history to wait for. */
  isFresh: boolean;
  isActive: boolean;
};

function AgentChatBody({
  tabId,
  workspaceId,
  agent,
  hasPoints,
  cwd,
  isReadOnly,
  isEnded,
  isFresh,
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

  useSessionLifecycle(tabId);
  useMarkViewed(tabId, isActive);
  useInitialPrompt(tabId);

  useEffect(() => {
    setAgentChatStreamTabVisible(tabId, isActive);
  }, [isActive, tabId]);

  const handlePendingUiCancel = useCallback(async () => {
    if (!liveSessionId || !pendingUiRequest) {
      return;
    }

    agentChatStore.getState().clearPendingUiAutoResponse(tabId);

    await getAgentChatBackend(tabId).respondToUiRequest(liveSessionId, pendingUiRequest.id, { cancelled: true });
  }, [liveSessionId, pendingUiRequest, tabId]);

  const handlePendingUiConfirm = useCallback(
    async (input: { value?: string; confirmed?: boolean }) => {
      if (!liveSessionId || !pendingUiRequest) {
        return;
      }

      await getAgentChatBackend(tabId).respondToUiRequest(liveSessionId, pendingUiRequest.id, input);
    },
    [liveSessionId, pendingUiRequest, tabId],
  );

  const handlePendingUiSelectCustomResponse = useCallback(
    async (value: string) => {
      if (!liveSessionId || !pendingUiRequest || pendingUiRequest.method !== "select") {
        return;
      }

      await getAgentChatBackend(tabId).respondWithCustomText(liveSessionId, pendingUiRequest.id, value);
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
        await getAgentChatBackend(tabId).respondToUiRequest(liveSessionId, pendingUiRequest.id, {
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
      <ContentLayout>
        <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
          <CenteredSpinner />
        </Box>
      </ContentLayout>
    );
  }

  if (!hasSession) {
    return (
      <ContentLayout>
        <Box sx={{ p: 2, display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
          <Typography color="textSecondary">{t("agentChat.session.starting")}</Typography>
        </Box>
      </ContentLayout>
    );
  }

  if (sessionState === "error") {
    return (
      <ContentLayout>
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
            {t("agentChat.session.startFailed")}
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
      </ContentLayout>
    );
  }

  return (
    <SideQuestionLayout
      sessionId={tabId}
      workspaceId={workspaceId}
      agent={agent}
      hasPoints={hasPoints}
      cwd={cwd}
      isActive={isActive}
      isReadOnly={isReadOnly}
    >
      <ContentLayout>
        <MemoizedTranscriptPane tabId={tabId} cwd={cwd} isActive={isActive} isReadOnly={isReadOnly} />
        {turnError ? (
          <Box sx={{ px: 2, pb: 1 }}>
            <Alert severity="error">{turnError}</Alert>
          </Box>
        ) : null}
        <ChatBlockedEntries sessionId={tabId} />
        <ReadOnlyNotice sessionId={tabId} />
        {isEnded ? (
          <EndedNotice sessionId={tabId} />
        ) : !isReadOnly ? (
          pendingUiRequest?.questions ? (
            <QuestionSetPrompt key={pendingUiRequest.id} sessionId={tabId} onCancel={handlePendingUiCancel} />
          ) : pendingUiRequest ? (
            <AgentPendingUiPrompt
              key={pendingUiRequest.id}
              request={pendingUiRequest}
              onCancel={handlePendingUiCancel}
              onConfirm={handlePendingUiConfirm}
              onSelectCustomResponse={handlePendingUiSelectCustomResponse}
            />
          ) : (
            <ComposerPane
              tabId={tabId}
              workspaceId={workspaceId}
              cwd={cwd}
              isActive={isActive}
              isReadyForAutoFocus={isReadyForAutoFocus}
            />
          )
        ) : null}
      </ContentLayout>
    </SideQuestionLayout>
  );
}

const MemoizedAgentChatView = memo(AgentChatViewComponent);
MemoizedAgentChatView.displayName = "AgentChatView";

/** Full agent chat tab: transcript, composer, and model controls. */
export const AgentChatView = MemoizedAgentChatView;

import { agentChatStore } from "../../../state/agentChatStore";
