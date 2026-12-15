import { Box, Paper, Typography } from "@mui/material";
import type { BackgroundCommandState } from "@yishan-io/core/agentChat";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { LuLoaderCircle, LuSquareTerminal } from "react-icons/lu";
import { agentChatStore } from "../../../state/agentChatStore";

type Props = { tabId: string };

const NO_COMMANDS: Readonly<Record<string, BackgroundCommandState>> = {};

/**
 * Lists the shell commands the agent runs in the background, above the composer: they go on while the chat goes on,
 * and leave the list when they end. Their call's card keeps how they ended.
 */
export function BackgroundCommandList({ tabId }: Props) {
  const { t } = useTranslation();
  const commands = agentChatStore((state) => state.sessionsByTabId[tabId]?.backgroundCommands ?? NO_COMMANDS);
  const running = useMemo(
    () => Object.entries(commands).filter(([, command]) => command.status === "running"),
    [commands],
  );

  if (running.length === 0) {
    return null;
  }

  return (
    <Box
      data-testid="background-command-list"
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 0.75,
        px: 0.5,
        py: 0.25,
        borderRadius: 1,
        bgcolor: "action.hover",
      }}
    >
      <Typography variant="caption" sx={{ color: "text.secondary", px: 0.5, fontWeight: 700 }}>
        {t("agentChat.backgroundCommands.title")}
      </Typography>
      {running.map(([callId, command]) => (
        <Paper
          key={callId}
          elevation={0}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            px: 1,
            py: 0.75,
            border: 1,
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Box
            component="span"
            aria-label={t("agentChat.backgroundCommands.running")}
            sx={{
              display: "inline-flex",
              color: "primary.main",
              animation: "background-command-spin 1s linear infinite",
              "@keyframes background-command-spin": {
                from: { transform: "rotate(0deg)" },
                to: { transform: "rotate(360deg)" },
              },
            }}
          >
            <LuLoaderCircle size={14} aria-hidden />
          </Box>
          <LuSquareTerminal size={16} aria-hidden />
          <Typography variant="body2" noWrap sx={{ minWidth: 0, flex: 1, color: "text.secondary" }}>
            {command.description || t("agentChat.backgroundCommands.untitled")}
          </Typography>
        </Paper>
      ))}
    </Box>
  );
}
