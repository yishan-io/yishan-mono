import { Box, Stack, Typography } from "@mui/material";
import { useDisplayPreference } from "@renderer/domains/preferences";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { chatPreference } from "../../../queries/chatPreference";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./ContentLayout";

type Props = {
  /** The role of the subagent that asks; absent when the chat's own agent asks. */
  originRole?: string;
  children: ReactNode;
};

/** The box at the bottom of a chat that holds what the agent asks. */
export function QuestionFrame({ originRole, children }: Props) {
  const { t } = useTranslation();
  const { width } = useDisplayPreference(chatPreference);
  const isFixedWidth = width === "fixed";

  return (
    <Box
      data-testid="agent-pending-ui-prompt"
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: isFixedWidth ? 2 : 1,
        bgcolor: "background.paper",
        boxShadow: "0 -4px 16px 0 rgba(0,0,0,0.12)",
        px: 1.5,
        py: 1.25,
        mb: 1,
        ...(isFixedWidth
          ? {
              alignSelf: "center",
              maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX,
              width: "calc(100% - 32px)",
            }
          : { mx: 2 }),
      }}
    >
      <Stack direction="row" spacing={1.25} sx={{ alignItems: "flex-start" }}>
        <Box
          sx={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            bgcolor: "primary.main",
            color: "primary.contrastText",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            mt: 0.25,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1 }}>
            ?
          </Typography>
        </Box>
        <Box sx={{ width: "100%", minWidth: 0 }}>
          {originRole ? (
            <Typography variant="caption" color="textSecondary" component="div" sx={{ mb: 0.25 }}>
              {t("agentChat.askUser.prompt.fromSubagent", { role: originRole })}
            </Typography>
          ) : null}
          <Stack spacing={2}>{children}</Stack>
        </Box>
      </Stack>
    </Box>
  );
}
