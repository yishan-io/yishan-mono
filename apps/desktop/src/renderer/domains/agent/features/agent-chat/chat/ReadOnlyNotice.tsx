import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuEye } from "react-icons/lu";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./ContentLayout";

/** Says, above the composer of a chat that may only read, that it changes no files. */
export function ReadOnlyNotice({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const isReadOnly = agentSessionStore((state) => state.sessions[sessionId]?.readOnly ?? false);
  if (!isReadOnly) return null;
  return (
    <Box
      sx={{
        px: 2,
        pb: 0.5,
        maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX,
        width: "100%",
        alignSelf: "center",
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        color: "text.secondary",
      }}
    >
      <LuEye size={12} aria-hidden />
      <Typography variant="caption" color="textSecondary">
        {t("agentChat.readOnly.notice")}
      </Typography>
    </Box>
  );
}
