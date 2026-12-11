import { Alert, Box, Button, Typography } from "@mui/material";
import { ScheduledRunChat } from "@renderer/domains/agent";
import { projectPrimaryWorkspace, useProject, useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { RunStatusIcon } from "@renderer/ui/automation/RunStatusIcon";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import type { Automation, AutomationRun } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuFolderOpen } from "react-icons/lu";
import { ResumeInTerminalButton } from "./ResumeInTerminalButton";
import { RunEventSummary } from "./RunEventSummary";

type Props = {
  automation: Automation;
  run: AutomationRun;
  onClose: () => void;
};

/**
 * One run of an automation, in a dialog: what started it, then the Yishan agent's conversation when it kept a session,
 * else what the agent printed. A Claude Code run that kept its session can be continued in a terminal.
 */
export function RunDetail({ automation, run, onClose }: Props) {
  const { t } = useTranslation();
  // Where the run ran: the project's primary workspace.
  const project = useProject(automation.projectId);
  const primary = project ? projectPrimaryWorkspace(project) : undefined;
  // A delegated run ran in the workspace it created, while it exists; the others in the primary workspace.
  const runWorkspace = useWorkspace(run.workspaceId);
  const where = runWorkspace ?? primary;
  const occurredAt = new Date(run.event.occurredAt).toLocaleString();
  // The agent the run ran: the automation may have changed agent since. Older runs did not keep it.
  const agentKind = run.agentKind ?? automation.action.agentRun?.agentKind;

  return (
    <ContentDialog
      open
      icon={<RunStatusIcon status={run.status} size={14} />}
      title={
        <>
          {t(`automation.runs.status.${run.status}`)}
          <Typography component="span" variant="body2" sx={{ ml: 1, color: "text.secondary" }}>
            {occurredAt}
          </Typography>
        </>
      }
      fillHeight
      flush
      onClose={onClose}
    >
      <RunEventSummary run={run} />
      {runWorkspace ? (
        <Box sx={{ px: 1.5, pt: 1.5 }}>
          <Button
            size="small"
            startIcon={<LuFolderOpen size={14} />}
            onClick={() => {
              workspaceStore.getState().activateWorkspace({ workspaceId: runWorkspace.id, projectId: run.projectId });
              onClose();
            }}
          >
            {t("automation.runs.openWorkspace", { name: runWorkspace.name })}
          </Button>
        </Box>
      ) : run.workspaceId ? (
        <Typography variant="caption" color="textSecondary" sx={{ display: "block", px: 1.5, pt: 1.5 }}>
          {t("automation.runs.workspaceGone")}
        </Typography>
      ) : null}
      {run.sessionId && where && agentKind === "claude" ? (
        <Box sx={{ px: 1.5, pt: 1.5 }}>
          <ResumeInTerminalButton
            sessionId={run.sessionId}
            workspaceId={where.id}
            projectId={where.projectId}
            title={automation.name}
          />
        </Box>
      ) : null}
      {run.errorMessage ? (
        <Alert severity="error" sx={{ m: 1.5, mb: 0, whiteSpace: "pre-wrap" }}>
          {run.errorMessage}
        </Alert>
      ) : null}
      <Box sx={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
        {run.sessionId && where && agentKind !== "claude" ? (
          <ScheduledRunChat
            sessionId={run.sessionId}
            workspaceId={where.id}
            cwd={where.localPath}
            title={automation.name}
          />
        ) : (
          <RunOutput run={run} />
        )}
      </Box>
    </ContentDialog>
  );
}

/** What a CLI agent printed, or why there is nothing to show yet. */
function RunOutput({ run }: { run: AutomationRun }) {
  const { t } = useTranslation();
  const isUnfinished = run.status === "pending" || run.status === "running";
  if (!run.responseBody) {
    const message =
      run.status === "skipped"
        ? t("automation.runs.notRun")
        : isUnfinished
          ? t("automation.runs.outputPending")
          : t("automation.runs.noOutput");
    return (
      <Typography variant="body2" color="textSecondary" sx={{ p: 1.5 }}>
        {message}
      </Typography>
    );
  }

  return (
    <Box
      component="pre"
      sx={{
        m: 0,
        p: 1.5,
        height: "100%",
        overflow: "auto",
        fontFamily: "monospace",
        fontSize: 12,
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
      }}
    >
      {run.responseBody}
    </Box>
  );
}
