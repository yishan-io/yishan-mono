import { Alert, Box, Button, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { closeDaemonTerminalSession, subscribeTerminalSessions } from "../../daemon/daemonTerminalClient";
import {
  applyLifecycleEvent,
  buildSessionActionKey,
  closeTerminalTabsForSession,
  resolveSessionLocationLabel,
  sortTerminalSessions,
} from "./terminalSessionListModel";

import { useProjects } from "@renderer/domains/workspace";
import { call } from "@renderer/rpc";
import type { SessionSummary } from "@shared/contracts/generated/daemon";

import { useWorkspaces, workspaceTitle } from "@renderer/domains/workspace";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { StatusIndicator } from "@renderer/ui/common/StatusIndicator";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import type { TerminalSessionLifecycleEvent } from "../../daemon/terminalWireTypes";

/** Builds one stable map key for in-flight close action tracking. */
/** Renders one settings panel for globally listing and managing terminal sessions. */
export function TerminalSettingsView() {
  const { t } = useTranslation();
  const projects = useProjects();
  const workspaces = useWorkspaces();
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [closingSessionIds, setClosingSessionIds] = useState<Set<string>>(new Set());
  const subscriptionRef = useRef<{ unsubscribe: () => void } | null>(null);

  useEffect(() => {
    let cancelled = false;

    /** Loads one latest session snapshot and wires one live lifecycle subscription. */
    const initializeSessions = async () => {
      try {
        setHasLoadError(false);
        const initialSessions = await call("terminal.listSessions", {});
        if (!cancelled) {
          setSessions(sortTerminalSessions(initialSessions));
        }
      } catch (error) {
        console.error("[TerminalSettingsView] Failed to load terminal sessions", error);
        if (!cancelled) {
          setHasLoadError(true);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }

      try {
        const subscription = await subscribeTerminalSessions({
          onData: (event) => {
            setSessions((previousSessions) => applyLifecycleEvent(previousSessions, event));
          },
          onError: (error) => {
            console.error("[TerminalSettingsView] Failed to subscribe terminal sessions", error);
          },
        });
        if (cancelled) {
          subscription.unsubscribe();
          return;
        }
        subscriptionRef.current = subscription;
      } catch (error) {
        console.error("[TerminalSettingsView] Failed to subscribe terminal sessions", error);
      }
    };

    void initializeSessions();

    return () => {
      cancelled = true;
      subscriptionRef.current?.unsubscribe();
      subscriptionRef.current = null;
    };
  }, []);

  const repoNameById = useMemo(() => {
    return new Map(projects.map((repo) => [repo.id, repo.name]));
  }, [projects]);
  const workspaceNameById = useMemo(() => {
    return new Map(workspaces.map((workspace) => [workspace.id, workspaceTitle(workspace)]));
  }, [workspaces]);
  const workspaceRepoIdByWorkspaceId = useMemo(() => {
    return new Map(workspaces.map((workspace) => [workspace.id, workspace.projectId]));
  }, [workspaces]);
  const groupedSessions = useMemo(() => {
    const groups = new Map<
      string,
      {
        projectName: string;
        sessions: Array<{
          session: SessionSummary;
          workspaceName: string;
          actionKey: string;
          isClosing: boolean;
          isRunning: boolean;
        }>;
      }
    >();

    for (const session of sessions) {
      const location = resolveSessionLocationLabel({
        session,
        repoNameById,
        workspaceNameById,
        workspaceRepoIdByWorkspaceId,
        unknownWorkspaceLabel: t("settings.terminal.unknownWorkspace"),
        unknownRepoLabel: t("settings.terminal.unknownRepo"),
      });
      const projectName = location.repoName;
      const groupKey = projectName.trim().toLowerCase();
      const existing = groups.get(groupKey);
      const sessionRow = {
        session,
        workspaceName: location.workspaceName,
        actionKey: buildSessionActionKey(session.sessionId),
        isClosing: closingSessionIds.has(buildSessionActionKey(session.sessionId)),
        isRunning: session.status === "running",
      };

      if (existing) {
        existing.sessions.push(sessionRow);
        continue;
      }

      groups.set(groupKey, {
        projectName,
        sessions: [sessionRow],
      });
    }

    return Array.from(groups.values()).sort((left, right) => left.projectName.localeCompare(right.projectName));
  }, [closingSessionIds, repoNameById, sessions, t, workspaceNameById, workspaceRepoIdByWorkspaceId]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <SettingsSectionHeader title={t("settings.terminal.title")} description={t("settings.terminal.description")} />
      <SettingsCard>
        {isLoading ? (
          <CenteredSpinner />
        ) : (
          <>
            {hasLoadError ? <Alert severity="error">{t("settings.terminal.loadError")}</Alert> : null}
            <Table
              size="small"
              sx={{
                mt: hasLoadError ? 1.5 : 0,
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
                {sessions.length === 0 ? (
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
                  groupedSessions.flatMap((group) => [
                    <TableRow key={`group-${group.projectName}`}>
                      <TableCell colSpan={5} sx={{ py: 1, bgcolor: "background.default", fontWeight: 600 }}>
                        {group.projectName}
                      </TableCell>
                    </TableRow>,
                    ...group.sessions.map(({ session, workspaceName, actionKey, isClosing, isRunning }) => (
                      <TableRow key={session.sessionId}>
                        <TableCell sx={{ fontFamily: MONO_FONT_FAMILY }}>{session.sessionId}</TableCell>
                        <TableCell>{workspaceName}</TableCell>
                        <TableCell sx={{ fontFamily: MONO_FONT_FAMILY }}>{session.pid}</TableCell>
                        <TableCell>
                          <StatusIndicator
                            label={
                              isRunning ? t("settings.terminal.status.running") : t("settings.terminal.status.exited")
                            }
                            color={isRunning ? "success" : "disabled"}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="small"
                            color="error"
                            disabled={!isRunning || isClosing}
                            onClick={() => {
                              setClosingSessionIds((previous) => {
                                const next = new Set(previous);
                                next.add(actionKey);
                                return next;
                              });

                              void closeDaemonTerminalSession({ sessionId: session.sessionId })
                                .then(() => {
                                  setSessions((previousSessions) =>
                                    previousSessions.filter((candidate) => candidate.sessionId !== session.sessionId),
                                  );
                                  closeTerminalTabsForSession(session.sessionId);
                                })
                                .catch((error) => {
                                  console.error("[TerminalSettingsView] Failed to close terminal session", error);
                                })
                                .finally(() => {
                                  setClosingSessionIds((previous) => {
                                    const next = new Set(previous);
                                    next.delete(actionKey);
                                    return next;
                                  });
                                });
                            }}
                          >
                            {isClosing ? t("settings.terminal.actions.killing") : t("settings.terminal.actions.kill")}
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
