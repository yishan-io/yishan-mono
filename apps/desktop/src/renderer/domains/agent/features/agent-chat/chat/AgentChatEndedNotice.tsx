import { Alert, Box, Button } from "@mui/material";
import { useTranslation } from "react-i18next";
import { closeAgentSession, continueAgentSession } from "../../../agentSessionFlows";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./AgentChatContentLayout";

/** Shown instead of the composer when the chat's Pi process ended: continue it (Pi resumes the session) or close the tab. */
export function AgentChatEndedNotice({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ px: 2, pb: 1, maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX, width: "100%", alignSelf: "center" }}>
      <Alert
        severity="warning"
        variant="outlined"
        action={
          <Box sx={{ display: "flex", gap: 0.5 }}>
            <Button color="inherit" size="small" onClick={() => void continueAgentSession(sessionId)}>
              {t("agentChat.ended.continue")}
            </Button>
            <Button color="inherit" size="small" onClick={() => closeAgentSession(sessionId)}>
              {t("agentChat.ended.close")}
            </Button>
          </Box>
        }
      >
        {t("agentChat.ended.message")}
      </Alert>
    </Box>
  );
}
