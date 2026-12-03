import { Box, Menu, MenuItem, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import type { PiSessionSummary } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { formatAgentSessionTitle } from "../../../chat/agentSkillText";
import { sessionQueries } from "../../../queries/sessionQueries";
import { formatSessionAge } from "./formatSessionAge";

type SessionHistoryMenuProps = {
  cwd: string;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  onSelectSession?: (session: PiSessionSummary, title: string) => void;
};

/** Popover menu listing past session summaries for one workspace. */
export function SessionHistoryMenu({ cwd, anchorEl, onClose, onSelectSession }: SessionHistoryMenuProps) {
  const { t } = useTranslation();
  const open = Boolean(anchorEl);
  const { data: sessions = [], error } = useQuery({ ...sessionQueries.history(useQueryScope(), cwd), enabled: open });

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
            key={session.sessionId}
            onClick={() => {
              onSelectSession?.(session, formattedTitle);
              onClose();
            }}
            dense
            sx={{ minWidth: 280 }}
          >
            <Box sx={{ display: "flex", flexDirection: "column", width: "100%", gap: 0.25 }}>
              <Typography variant="body2" noWrap>
                {formattedTitle || t("agentChat.history.untitled")}
              </Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography variant="caption" color="textSecondary">
                  {formatSessionAge(session.timestamp, t)}
                </Typography>
                {session.model && (
                  <Typography variant="caption" color="textDisabled">
                    {session.model}
                  </Typography>
                )}
              </Box>
            </Box>
          </MenuItem>
        );
      })}
    </Menu>
  );
}
