import { Box, IconButton, Tooltip } from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { LuArrowUp } from "react-icons/lu";
import { isAgentSessionBusy } from "../../../chat/agentChatTypes";
import { abortAgent } from "../../../commands/agentChatCommands";
import { agentChatStore } from "../../../state/agentChatStore";
import { AgentChatUsageSummaryLabel } from "../session/AgentChatUsageSummaryLabel";
import { AgentChatVoiceButton } from "./AgentChatVoiceButton";
import { SessionModelSelector } from "./SessionModelSelector";

type Props = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  /** Whether there is a draft or an attachment to send. */
  hasContent: boolean;
  isManualCompactPending: boolean;
  onCompact: () => void;
  onSubmit: () => void;
  onVoiceText: (text: string) => void;
};

/** The composer action bar: model selector, usage details, voice, stop/submit. */
export function AgentChatComposerFooter({
  tabId,
  workspaceId,
  cwd,
  hasContent,
  isManualCompactPending,
  onCompact,
  onSubmit,
  onVoiceText,
}: Props) {
  const { t } = useTranslation();
  const sessionId = agentChatStore((state) => state.sessionsByTabId[tabId]?.sessionId ?? null);
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  const handleAbort = async () => {
    if (!sessionId) return;
    try {
      await abortAgent({ tabId, sessionId });
    } catch (error) {
      agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
    }
  };

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 4, px: 1, minHeight: 18 }}>
      <SessionModelSelector tabId={tabId} workspaceId={workspaceId} cwd={cwd} />
      <AgentChatUsageSummaryLabel
        tabId={tabId}
        compactDisabled={sessionState !== "idle" || !sessionId || isManualCompactPending}
        onCompact={onCompact}
      />
      <Box sx={{ flex: 1 }} />
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, overflow: "visible" }}>
        <AgentChatVoiceButton
          onText={onVoiceText}
          disabled={sessionState === "starting"}
          disabledMessage={t("agentChat.voice.unavailableStarting")}
        />
        {isAgentSessionBusy(sessionState) ? (
          <Tooltip title={t("agentChat.composer.stop")} placement="top">
            <span>
              <IconButton
                onClick={() => void handleAbort()}
                aria-label={t("agentChat.composer.stop")}
                sx={{
                  width: 34,
                  height: 34,
                  p: 0,
                  border: "1px solid",
                  borderColor: (theme) => (theme.palette.mode === "dark" ? "divider" : theme.palette.error.main),
                  bgcolor: (theme) => (theme.palette.mode === "dark" ? "background.paper" : theme.palette.error.main),
                  color: (theme) =>
                    theme.palette.mode === "dark" ? "text.secondary" : theme.palette.error.contrastText,
                  borderRadius: 999,
                  boxShadow: 1,
                  transition: "background-color 120ms ease, border-color 120ms ease",
                  "&:hover": {
                    bgcolor: (theme) => (theme.palette.mode === "dark" ? "action.hover" : theme.palette.error.dark),
                  },
                }}
              >
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: 0.5,
                    bgcolor: "currentColor",
                  }}
                />
              </IconButton>
            </span>
          </Tooltip>
        ) : (
          <Tooltip title={t("agentChat.composer.submit")} placement="top">
            <span>
              <IconButton
                onClick={onSubmit}
                disabled={sessionState === "starting" || isManualCompactPending || !hasContent}
                aria-label={t("agentChat.composer.submit")}
                sx={{
                  width: 34,
                  height: 34,
                  p: 0,
                  border: "1px solid",
                  borderColor: "primary.main",
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                  borderRadius: 999,
                  boxShadow: 1,
                  transition: "background-color 120ms ease, border-color 120ms ease",
                  "&:hover": {
                    bgcolor: "primary.dark",
                  },
                  "&.Mui-disabled": {
                    borderColor: "action.disabledBackground",
                    bgcolor: "action.disabledBackground",
                    color: "action.disabled",
                    boxShadow: 0,
                  },
                }}
              >
                <LuArrowUp size={16} />
              </IconButton>
            </span>
          </Tooltip>
        )}
      </Box>
    </Box>
  );
}
