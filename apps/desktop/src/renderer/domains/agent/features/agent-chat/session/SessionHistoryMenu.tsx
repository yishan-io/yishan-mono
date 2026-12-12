import { Box, Menu, MenuItem, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { formatTimeAgo } from "@renderer/ui/common/formatTimeAgo";
import { useQuery } from "@tanstack/react-query";
import type { ClaudeOpenIn } from "@yishan-io/core";
import { formatAgentSessionTitle } from "@yishan-io/core/agentChat";
import { useTranslation } from "react-i18next";
import { type RecentAgentChat, sessionQueries } from "../../../queries/sessionQueries";
import { ClaudeOpenOtherWayButton } from "../chat/ClaudeOpenOtherWayButton";
import { RecentAgentChatIcon } from "../chat/RecentAgentChatIcon";

type SessionHistoryMenuProps = {
  cwd: string;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  /** `openIn` is set when the user picked the other way to open a Claude Code session than their setting. */
  onSelectSession?: (session: RecentAgentChat, title: string, openIn?: ClaudeOpenIn) => void;
};

/** The most chats the menu lists; the daemon's own cap. */
const HISTORY_SESSION_LIMIT = 50;

/** Popover menu listing the past chats of one workspace, of the Yishan agent and Claude Code. */
export function SessionHistoryMenu({ cwd, anchorEl, onClose, onSelectSession }: SessionHistoryMenuProps) {
  const { t } = useTranslation();
  const open = Boolean(anchorEl);
  const { data: sessions = [], error } = useQuery({
    ...sessionQueries.recent(useQueryScope(), cwd, HISTORY_SESSION_LIMIT),
    enabled: open,
  });

  return (
    <Menu
      anchorEl={anchorEl}
      open={open}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "right" }}
      slotProps={{ paper: { sx: { maxWidth: 360, maxHeight: 320 } } }}
    >
      {error && (
        <MenuItem disabled>
          <Typography variant="body2" color="textSecondary">
            {t("agentChat.history.loadFailed")}
          </Typography>
        </MenuItem>
      )}
      {!error && sessions.length === 0 && (
        <MenuItem disabled sx={{ flexDirection: "column", alignItems: "flex-start" }}>
          <Typography variant="body2" color="textSecondary">
            {t("agentChat.history.empty")}
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: "text.disabled",
              wordBreak: "break-all",
              maxWidth: 320,
            }}
          >
            cwd: {cwd}
          </Typography>
        </MenuItem>
      )}
      {sessions.map((session) => {
        const formattedTitle = formatAgentSessionTitle(session.previewText || "", "Agent Chat", session.sessionName);

        return (
          <MenuItem
            key={`${session.agentKind}:${session.sessionId}`}
            onClick={() => {
              onSelectSession?.(session, formattedTitle);
              onClose();
            }}
            dense
            sx={{ minWidth: 280 }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, width: "100%", minWidth: 0 }}>
              <RecentAgentChatIcon agentKind={session.agentKind} />
              <Box sx={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1, gap: 0.25 }}>
                <Typography variant="body2" noWrap>
                  {formattedTitle || t("agentChat.history.untitled")}
                </Typography>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Typography variant="caption" color="textSecondary">
                    {formatTimeAgo(session.timestamp, t)}
                  </Typography>
                  {session.model && (
                    <Typography variant="caption" color="textDisabled">
                      {session.model}
                    </Typography>
                  )}
                </Box>
              </Box>
              {session.agentKind === "claude" ? (
                <ClaudeOpenOtherWayButton
                  onOpen={(openIn) => {
                    onSelectSession?.(session, formattedTitle, openIn);
                    onClose();
                  }}
                />
              ) : null}
            </Box>
          </MenuItem>
        );
      })}
    </Menu>
  );
}
