import { Box } from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { LuArrowUp } from "react-icons/lu";
import { isAgentSessionBusy } from "../../../chat/types";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { UsageSummary } from "../session/UsageSummary";
import { ComposerMoreMenu } from "./ComposerMoreMenu";
import { PermissionModeControl } from "./PermissionModeControl";
import { RoundButton } from "./RoundButton";
import { SessionModelSelector } from "./SessionModelSelector";

type Props = {
  tabId: string;
  /** Whether there is a draft or an attachment to send. */
  hasContent: boolean;
  isManualCompactPending: boolean;
  onCompact: () => void;
  onSubmit: () => void;
};

/** The composer's footer of faint text: model, Claude's permission mode, then usage, ⋯ and the one solid button. */
export function ComposerFooter({ tabId, hasContent, isManualCompactPending, onCompact, onSubmit }: Props) {
  const { t } = useTranslation();
  const sessionId = agentChatStore((state) => state.sessionsByTabId[tabId]?.sessionId ?? null);
  const sessionState = agentChatStore((state) => state.sessionsByTabId[tabId]?.state ?? "starting");
  const canCompact = agentChatStore(
    (state) => !state.sessionsByTabId[tabId]?.unsupportedMethods.includes("agentSession.compact"),
  );
  const handleAbort = async () => {
    if (!sessionId) return;
    try {
      await getAgentChatBackend(tabId).abort(sessionId);
    } catch (error) {
      agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
    }
  };

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 1, minHeight: 18, color: "text.secondary" }}>
      {/* Wraps in a narrow chat, so usage, more and send always stay in view. */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 2,
          rowGap: 0.5,
        }}
      >
        <SessionModelSelector tabId={tabId} />
        <PermissionModeControl tabId={tabId} />
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
        <UsageSummary
          tabId={tabId}
          compactDisabled={sessionState !== "idle" || !sessionId || isManualCompactPending}
          {...(canCompact ? { onCompact } : {})}
        />
        <ComposerMoreMenu tabId={tabId} />
        {isAgentSessionBusy(sessionState) ? (
          <RoundButton label={t("agentChat.composer.stop")} tone="ink" size={30} onClick={() => void handleAbort()}>
            <Box sx={{ width: 10, height: 10, borderRadius: 0.5, bgcolor: "currentColor" }} />
          </RoundButton>
        ) : (
          <RoundButton
            label={t("agentChat.composer.submit")}
            tone="primary"
            size={30}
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
