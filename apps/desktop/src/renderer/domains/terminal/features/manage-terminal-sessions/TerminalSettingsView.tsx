import { Alert, Box, Button, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useProjects, useWorkspaces } from "@renderer/domains/workspace";
import { showToast } from "@renderer/toast/toastStore";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { StatusIndicator } from "@renderer/ui/common/StatusIndicator";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { stopSession } from "../../mutations/terminalMutations";
import { terminalQueries } from "../../queries/terminalQueries";
import { groupSessionsByProject } from "./groupSessions";

/** Renders one settings panel for globally listing and managing terminal sessions. */
export function TerminalSettingsView() {
  const { t } = useTranslation();
  const projects = useProjects();
  const workspaces = useWorkspaces();
  const { data: sessions, isPending, isError } = useQuery(terminalQueries.sessions());
  const [stoppingIds, setStoppingIds] = useState<ReadonlySet<string>>(new Set());
  const groups = useMemo(
    () =>
      groupSessionsByProject(sessions ?? [], {
        projects,
        workspaces,
        unknownWorkspace: t("settings.terminal.unknownWorkspace"),
        unknownProject: t("settings.terminal.unknownRepo"),
      }),
    [sessions, projects, workspaces, t],
  );

  const stop = async (sessionId: string) => {
    setStoppingIds((current) => new Set(current).add(sessionId));
    try {
      await stopSession(sessionId);
    } catch (error) {
      showToast({
        severity: "error",
        title: t("terminal.notice.closeFailed"),
        message: t("terminal.notice.cleanupFailed", { id: sessionId, error: getErrorMessage(error) }),
      });
    } finally {
      setStoppingIds((current) => new Set([...current].filter((id) => id !== sessionId)));
    }
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <SettingsSectionHeader title={t("settings.terminal.title")} description={t("settings.terminal.description")} />
      <SettingsCard>
        {isPending ? (
          <CenteredSpinner />
        ) : (
          <>
            {isError ? <Alert severity="error">{t("settings.terminal.loadError")}</Alert> : null}
            <Table
              size="small"
              sx={{
                mt: isError ? 1.5 : 0,
                "& th": {
                  fontWeight: 600,
                  borderBottomColor: "divider",
                },
                "& th, & td": {
                  borderBottomColor: "divider",
                },
                "& tbody tr:last-of-type td": {
                  borderBottom: "none",
                },
              }}
            >
              <TableHead>
                <TableRow>
                  <TableCell>{t("settings.terminal.columns.session")}</TableCell>
                  <TableCell>{t("settings.terminal.columns.workspace")}</TableCell>
                  <TableCell>{t("settings.terminal.columns.pid")}</TableCell>
                  <TableCell>{t("settings.terminal.columns.status")}</TableCell>
                  <TableCell align="right">{t("settings.terminal.columns.actions")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {groups.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <Typography
                        variant="body2"
                        sx={{
                          color: "text.secondary",
                          py: 1,
                        }}
                      >
                        {t("settings.terminal.empty")}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  groups.flatMap((group) => [
                    <TableRow key={`group-${group.projectName}`}>
                      <TableCell colSpan={5} sx={{ py: 1, bgcolor: "background.default", fontWeight: 600 }}>
                        {group.projectName}
                      </TableCell>
                    </TableRow>,
                    ...group.sessions.map(({ session, workspaceName }) => (
                      <TableRow key={session.sessionId}>
                        <TableCell sx={{ fontFamily: MONO_FONT_FAMILY }}>{session.sessionId}</TableCell>
                        <TableCell>{workspaceName}</TableCell>
                        <TableCell sx={{ fontFamily: MONO_FONT_FAMILY }}>{session.pid}</TableCell>
                        <TableCell>
                          <StatusIndicator label={t("settings.terminal.status.running")} color="success" />
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="small"
                            color="error"
                            disabled={stoppingIds.has(session.sessionId)}
                            onClick={() => void stop(session.sessionId)}
                          >
                            {stoppingIds.has(session.sessionId)
                              ? t("settings.terminal.actions.killing")
                              : t("settings.terminal.actions.kill")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    )),
                  ])
                )}
              </TableBody>
            </Table>
          </>
        )}
      </SettingsCard>
    </Box>
  );
}
