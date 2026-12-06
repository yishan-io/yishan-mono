import { Alert, Box, IconButton, Tooltip, Typography } from "@mui/material";
import { ScheduledRunChat } from "@renderer/domains/agent";
import { projectPrimaryWorkspace, useProject } from "@renderer/domains/workspace";
import { JobRunStatusIcon } from "@renderer/ui/scheduled-job/JobRunStatusIcon";
import type { Job, Run } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { LuX } from "react-icons/lu";
import { ResumeInTerminalButton } from "./ResumeInTerminalButton";

type Props = {
  job: Job;
  run: Run;
  onClose: () => void;
};

/**
 * One run of a job: the Yishan agent's conversation when it kept a session, else what the agent printed. A
 * Claude Code run that kept its session can be continued in a terminal.
 */
export function RunDetail({ job, run, onClose }: Props) {
  const { t } = useTranslation();
  const project = useProject(job.projectId);
  const primary = project ? projectPrimaryWorkspace(project) : undefined;
  const scheduledFor = new Date(run.scheduledFor).toLocaleString();
  // The agent the run ran: the job may have changed agent since. Runs from before runs kept it use the job's.
  const agentKind = run.agentKind ?? job.agentKind;

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <JobRunStatusIcon status={run.status} size={13} />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {t(`scheduledJob.runs.status.${run.status}`)}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary", flex: 1 }} noWrap>
          {scheduledFor}
        </Typography>
        <Tooltip title={t("scheduledJob.runs.close")}>
          <IconButton onClick={onClose} aria-label={t("scheduledJob.runs.close")}>
            <LuX size={14} />
          </IconButton>
        </Tooltip>
      </Box>
      {run.sessionId && primary && agentKind === "claude" ? (
        <Box sx={{ px: 1.5, pt: 1.5 }}>
          <ResumeInTerminalButton
            sessionId={run.sessionId}
            workspaceId={primary.id}
            projectId={job.projectId}
            title={job.name}
          />
        </Box>
      ) : null}
      {run.errorMessage ? (
        <Alert severity="error" variant="outlined" sx={{ m: 1.5, mb: 0, whiteSpace: "pre-wrap" }}>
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
    </Box>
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
