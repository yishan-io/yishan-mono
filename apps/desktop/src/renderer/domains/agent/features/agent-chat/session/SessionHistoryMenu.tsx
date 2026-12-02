import { Box, Menu, MenuItem, Typography } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import type { PiSessionSummary } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatAgentSessionTitle } from "../../../skills/agentSkillText";

type SessionHistoryMenuProps = {
  cwd: string;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  onSelectSession?: (session: PiSessionSummary, title: string) => void;
};

/** Formats a timestamp as a relative label (e.g. "2h ago", "yesterday"). */
function relativeTime(timestamp: string, t: TFunction): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";

  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  const diffHour = Math.floor(diffMs / 3_600_000);
  const diffDay = Math.floor(diffMs / 86_400_000);

  if (diffMin < 1) return t("common.time.now");
  if (diffMin < 60) return t("common.time.minutesAgo", { value: diffMin });
  if (diffHour < 24) return t("common.time.hoursAgo", { value: diffHour });
  if (diffDay < 7) return t("common.time.daysAgo", { value: diffDay });
  return date.toLocaleDateString();
}

/** Popover menu listing past session summaries for one workspace. */
export function SessionHistoryMenu({ cwd, anchorEl, onClose, onSelectSession }: SessionHistoryMenuProps) {
  const { t } = useTranslation();
  const [sessions, setSessions] = useState<PiSessionSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const loadSessions = useCallback(async () => {
    try {
      setError(null);
      const summaries = await daemonClient.call("pi.listSessions", { cwd });
      if (!mountedRef.current) return;
      setSessions(summaries);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(getErrorMessage(err));
    }
  }, [cwd]);

  useEffect(() => {
    if (!anchorEl) return;
    mountedRef.current = true;
    loadSessions();
    return () => {
      mountedRef.current = false;
    };
  }, [anchorEl, loadSessions]);

  const open = Boolean(anchorEl);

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
                  {relativeTime(session.timestamp, t)}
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
