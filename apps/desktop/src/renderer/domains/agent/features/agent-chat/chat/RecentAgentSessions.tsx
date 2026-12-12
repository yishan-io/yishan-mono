import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { formatTimeAgo } from "@renderer/ui/common/formatTimeAgo";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { formatAgentSessionTitle } from "@yishan-io/core/agentChat";
import { useTranslation } from "react-i18next";
import { LuHistory } from "react-icons/lu";
import { sessionQueries } from "../../../queries/sessionQueries";
import { ClaudeOpenOtherWayButton } from "./ClaudeOpenOtherWayButton";
import { RecentAgentChatIcon } from "./RecentAgentChatIcon";
import { openRecentAgentChat } from "./openRecentAgentChat";

const RECENT_SESSION_LIMIT = 10;

type RecentAgentSessionsProps = {
  workspaceId: string;
  cwd?: string;
};

/** Lists recent chats of a workspace, of the Yishan agent and Claude Code, when no tabs are open. */
export function RecentAgentSessions({ workspaceId, cwd }: RecentAgentSessionsProps) {
  const { t } = useTranslation();
  const {
    data: sessions = [],
    error,
    isLoading,
  } = useQuery({ ...sessionQueries.recent(useQueryScope(), cwd ?? "", RECENT_SESSION_LIMIT), enabled: Boolean(cwd) });

  if (!cwd) {
    return null;
  }

  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 0,
        p: 1.5,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 1, color: "text.secondary" }}>
        <LuHistory size={16} aria-hidden />
        <Typography variant="body2">{t("launch.recent.title")}</Typography>
      </Box>
      {isLoading ? <CircularProgress size={18} /> : null}
      {error ? (
        <Typography
          variant="caption"
          sx={{
            color: "error.main",
          }}
        >
          {t("launch.recent.loadError")}: {getErrorMessage(error)}
        </Typography>
      ) : null}
      {!isLoading && !error && sessions.length === 0 ? (
        <Typography variant="caption" color="textDisabled">
          {t("launch.recent.empty")}
        </Typography>
      ) : null}
      {!isLoading && !error && sessions.length > 0 ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
          {sessions.map((session) => {
            const title =
              formatAgentSessionTitle(
                session.previewText || "",
                t("launch.recent.defaultTitle"),
                session.sessionName,
              ) || t("launch.recent.defaultTitle");
            return (
              <Box key={`${session.agentKind}:${session.sessionId}`} sx={{ display: "flex", alignItems: "center" }}>
                <Button
                  variant="text"
                  color="inherit"
                  onClick={() => openRecentAgentChat({ chat: session, workspaceId, cwd, title })}
                  sx={{ flex: 1, minWidth: 0, justifyContent: "space-between", textAlign: "left", gap: 1 }}
                >
                  <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                    <RecentAgentChatIcon agentKind={session.agentKind} />
                    <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {title}
                    </Box>
                  </Box>
                  <Typography
                    component="span"
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      flexShrink: 0,
                    }}
                  >
                    {formatTimeAgo(session.timestamp, t)}
                  </Typography>
                </Button>
                {session.agentKind === "claude" ? (
                  <ClaudeOpenOtherWayButton
                    onOpen={(openIn) => openRecentAgentChat({ chat: session, workspaceId, cwd, title, openIn })}
                  />
                ) : null}
              </Box>
            );
          })}
        </Box>
      ) : null}
    </Box>
  );
}
