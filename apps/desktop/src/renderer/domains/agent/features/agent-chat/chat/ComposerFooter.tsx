import { Box } from "@mui/material";
import { sessionStore } from "@renderer/domains/session";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { LuArrowUp } from "react-icons/lu";
import { isAgentSessionBusy } from "../../../chat/types";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { UsageSummary } from "../session/UsageSummary";
import { RoundButton } from "./RoundButton";
import { SessionModelSelector } from "./SessionModelSelector";
import { VoiceButton } from "./VoiceButton";

type Props = {
  tabId: string;
  /** Whether there is a draft or an attachment to send. */
  hasContent: boolean;
  isManualCompactPending: boolean;
  onCompact: () => void;
  onSubmit: () => void;
  onVoiceText: (text: string) => void;
};

/** The composer action bar: model selector, usage details, voice (signed in only), stop/submit. */
export function ComposerFooter({ tabId, hasContent, isManualCompactPending, onCompact, onSubmit, onVoiceText }: Props) {
  const { t } = useTranslation();
  const sessionId = agentChatStore((state) => state.sessionsByTabId[tabId]?.sessionId ?? null);
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  // Voice input is a cloud feature: it counts against the cloud organization's usage.
  const isSignedIn = sessionStore((state) => state.status === "signed-in");
  const handleAbort = async () => {
    if (!sessionId) return;
    try {
      await getAgentChatBackend(tabId).abort(sessionId);
    } catch (error) {
      agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
    }
  };

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 4, px: 1, minHeight: 18 }}>
      <SessionModelSelector tabId={tabId} />
      <UsageSummary
        tabId={tabId}
        compactDisabled={sessionState !== "idle" || !sessionId || isManualCompactPending}
        onCompact={onCompact}
      />
      <Box sx={{ flex: 1 }} />
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, overflow: "visible" }}>
        {isSignedIn ? (
          <VoiceButton
            onText={onVoiceText}
            disabled={sessionState === "starting"}
            disabledMessage={t("agentChat.voice.unavailableStarting")}
          />
        ) : null}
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
