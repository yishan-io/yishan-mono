import { Alert, Box, Typography } from "@mui/material";
import { ScheduledRunChat } from "@renderer/domains/agent";
import { projectPrimaryWorkspace, useProject } from "@renderer/domains/workspace";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import { JobRunStatusIcon } from "@renderer/ui/scheduled-job/JobRunStatusIcon";
import type { Job, Run } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { ResumeInTerminalButton } from "./ResumeInTerminalButton";

type Props = {
  job: Job;
  run: Run;
  onClose: () => void;
};

/**
 * One run of a job, in a dialog: the Yishan agent's conversation when it kept a session, else what the agent printed. A
 * Claude Code run that kept its session can be continued in a terminal.
 */
export function RunDetail({ job, run, onClose }: Props) {
  const { t } = useTranslation();
  // Where the run ran: the project's primary workspace.
  const project = useProject(job.projectId);
  const primary = project ? projectPrimaryWorkspace(project) : undefined;
  const scheduledFor = new Date(run.scheduledFor).toLocaleString();
  // The agent the run ran: the job may have changed agent since. Runs from before runs kept it use the job's.
  const agentKind = run.agentKind ?? job.agentKind;

  return (
    <ContentDialog
      open
      icon={<JobRunStatusIcon status={run.status} size={14} />}
      title={
        <>
          {t(`scheduledJob.runs.status.${run.status}`)}
          <Typography component="span" variant="body2" sx={{ ml: 1, color: "text.secondary" }}>
            {scheduledFor}
          </Typography>
        </>
      }
      fillHeight
      flush
      onClose={onClose}
    >
      {run.sessionId && primary && agentKind === "claude" ? (
        <Box sx={{ px: 1.5, pt: 1.5 }}>
          <ResumeInTerminalButton
            sessionId={run.sessionId}
            workspaceId={primary.id}
            projectId={primary.projectId}
            title={job.name}
          />
        </Box>
      ) : null}
      {run.errorMessage ? (
        <Alert severity="error" sx={{ m: 1.5, mb: 0, whiteSpace: "pre-wrap" }}>
          {run.errorMessage}
        </Alert>
      ) : null}
      <Box sx={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
        {run.sessionId && primary && agentKind !== "claude" ? (
          <ScheduledRunChat
            sessionId={run.sessionId}
            workspaceId={primary.id}
            cwd={primary.localPath}
            title={job.name}
          />
        ) : (
          <RunOutput run={run} />
        )}
      </Box>
    </ContentDialog>
  );
}

/** What a CLI agent printed, or why there is nothing to show yet. */
function RunOutput({ run }: { run: Run }) {
  const { t } = useTranslation();
  const isUnfinished = run.status === "pending" || run.status === "running";
  if (!run.responseBody) {
    return (
      <Typography variant="body2" color="textSecondary" sx={{ p: 1.5 }}>
        {isUnfinished ? t("scheduledJob.runs.outputPending") : t("scheduledJob.runs.noOutput")}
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
