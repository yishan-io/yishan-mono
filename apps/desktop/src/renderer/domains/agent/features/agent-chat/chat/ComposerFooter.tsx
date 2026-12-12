import { Box } from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { LuArrowUp } from "react-icons/lu";
import { isAgentSessionBusy } from "../../../chat/types";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { UsageSummary } from "../session/UsageSummary";
import { OpenInTerminalButton } from "./OpenInTerminalButton";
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

/** The composer action bar: model selector, Claude's permission mode and terminal hand-off, usage, stop/submit. */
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
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 1, minHeight: 18 }}>
      {/* Wraps in a narrow chat, so stop and submit always stay in view. */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 4,
          rowGap: 0.5,
        }}
      >
        <SessionModelSelector tabId={tabId} />
        <PermissionModeControl tabId={tabId} />
        <UsageSummary
          tabId={tabId}
          compactDisabled={sessionState !== "idle" || !sessionId || isManualCompactPending}
          {...(canCompact ? { onCompact } : {})}
        />
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexShrink: 0 }}>
        <OpenInTerminalButton tabId={tabId} />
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
