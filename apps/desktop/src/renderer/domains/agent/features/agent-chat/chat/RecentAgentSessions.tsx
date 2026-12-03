import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuHistory } from "react-icons/lu";
import { formatAgentSessionTitle } from "../../../chat/agentSkillText";
import { sessionQueries } from "../../../queries/sessionQueries";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { formatSessionAge } from "../session/formatSessionAge";

const RECENT_SESSION_LIMIT = 5;

type RecentAgentSessionsProps = {
  workspaceId: string;
  cwd?: string;
};

/** Lists recent Pi sessions for a workspace when no tabs are open. */
export function RecentAgentSessions({ workspaceId, cwd }: RecentAgentSessionsProps) {
  const { t } = useTranslation();
  const {
    data = [],
    error,
    isLoading,
  } = useQuery({ ...sessionQueries.history(useQueryScope(), cwd ?? ""), enabled: Boolean(cwd) });
  const sessions = data.slice(0, RECENT_SESSION_LIMIT);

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
              <Button
                key={session.sessionId}
                variant="text"
                color="inherit"
                onClick={() =>
                  agentSessionStore.getState().open({ workspaceId, title, cwd, sessionId: session.sessionId })
                }
                sx={{ justifyContent: "space-between", textAlign: "left" }}
              >
                <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {title}
                </Box>
                <Typography
                  component="span"
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                    ml: 1,
                    flexShrink: 0,
                  }}
                >
                  {formatSessionAge(session.timestamp, t)}
                </Typography>
              </Button>
            );
          })}
        </Box>
      ) : null}
    </Box>
  );
}
