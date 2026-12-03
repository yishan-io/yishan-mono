import { Box } from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { LuArrowUp } from "react-icons/lu";
import { isAgentSessionBusy } from "../../../chat/agentChatTypes";
import { abortAgent } from "../../../runtime/piCommands";
import { agentChatStore } from "../../../state/agentChatStore";
import { UsageSummary } from "../session/UsageSummary";
import { RoundButton } from "./RoundButton";
import { SessionModelSelector } from "./SessionModelSelector";
import { VoiceButton } from "./VoiceButton";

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
export function ComposerFooter({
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
      <UsageSummary
        tabId={tabId}
        compactDisabled={sessionState !== "idle" || !sessionId || isManualCompactPending}
        onCompact={onCompact}
      />
      <Box sx={{ flex: 1 }} />
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, overflow: "visible" }}>
        <VoiceButton
          onText={onVoiceText}
          disabled={sessionState === "starting"}
          disabledMessage={t("agentChat.voice.unavailableStarting")}
        />
        {isAgentSessionBusy(sessionState) ? (
          <RoundButton label={t("agentChat.composer.stop")} tone="error" size={34} onClick={() => void handleAbort()}>
            <Box sx={{ width: 12, height: 12, borderRadius: 0.5, bgcolor: "currentColor" }} />
          </RoundButton>
        ) : (
          <RoundButton
            label={t("agentChat.composer.submit")}
            tone="primary"
            size={34}
            disabled={sessionState === "starting" || isManualCompactPending || !hasContent}
            onClick={onSubmit}
          >
            <LuArrowUp size={16} />
          </RoundButton>
        )}
      </Box>
    </Box>
  );
}
