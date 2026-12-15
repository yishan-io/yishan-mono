import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { BackgroundCommandState } from "@yishan-io/core/agentChat";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuLoaderCircle, LuSquareTerminal, LuX } from "react-icons/lu";
import { stopBackgroundCommand } from "../../../runtime/ysBackgroundCommands";
import { agentChatStore } from "../../../state/agentChatStore";

type Props = { tabId: string };

const NO_COMMANDS: Readonly<Record<string, BackgroundCommandState>> = {};

const SPIN_SX = {
  display: "inline-flex",
  animation: "background-command-spin 1s linear infinite",
  "@keyframes background-command-spin": {
    from: { transform: "rotate(0deg)" },
    to: { transform: "rotate(360deg)" },
  },
} as const;

/**
 * Lists the shell commands the agent runs in the background, above the composer: they go on while the chat goes on,
 * and leave the list when they end. Their call's card keeps how they ended.
 */
export function BackgroundCommandList({ tabId }: Props) {
  const { t } = useTranslation();
  const sessionId = agentChatStore((state) => state.sessionsByTabId[tabId]?.sessionId ?? null);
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
        <BackgroundCommandRow key={callId} sessionId={sessionId} command={command} />
      ))}
    </Box>
  );
}

/** One running command, which the user can stop. */
function BackgroundCommandRow({ sessionId, command }: { sessionId: string | null; command: BackgroundCommandState }) {
  const { t } = useTranslation();
  const [isStopping, setIsStopping] = useState(false);
  const { taskId } = command;
  const label = command.description || t("agentChat.backgroundCommands.untitled");

  const handleStop = async () => {
    if (!sessionId || !taskId) return;
    setIsStopping(true);
    try {
      // The row leaves the list when the stopped command's end arrives.
      await stopBackgroundCommand(sessionId, taskId);
    } catch (error) {
      setIsStopping(false);
      showToast({
        severity: "error",
        message: t("agentChat.backgroundCommands.stopFailed", { error: getErrorMessage(error) }),
      });
    }
  };

  return (
    <Paper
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
        sx={{ ...SPIN_SX, color: "primary.main" }}
      >
        <LuLoaderCircle size={14} aria-hidden />
      </Box>
      <LuSquareTerminal size={16} aria-hidden />
      <Typography variant="body2" noWrap sx={{ minWidth: 0, flex: 1, color: "text.secondary" }}>
        {label}
      </Typography>
      {sessionId && taskId ? (
        <Tooltip title={t("agentChat.backgroundCommands.stop")} placement="top">
          <span>
            <IconButton
              aria-label={t("agentChat.backgroundCommands.stopNamed", { name: label })}
              disabled={isStopping}
              onClick={() => void handleStop()}
              sx={{ p: 0.5, border: 1, borderColor: "divider", bgcolor: "background.paper", flexShrink: 0 }}
            >
              {isStopping ? (
                <Box component="span" sx={SPIN_SX}>
                  <LuLoaderCircle size={14} aria-hidden />
                </Box>
              ) : (
                <LuX size={14} aria-hidden />
              )}
            </IconButton>
          </span>
        </Tooltip>
      ) : null}
    </Paper>
  );
}
