import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuBot, LuLoaderCircle, LuRefreshCw, LuTriangleAlert, LuX } from "react-icons/lu";
import type { AgentSubagentCancelState } from "../../../chat/agentChatTypes";
import type { RunningSubagent } from "../../../chat/subagentRuns";

type Props = {
  subagent: RunningSubagent;
  cancelState?: AgentSubagentCancelState;
  onOpen: (subagent: RunningSubagent) => void;
  onCancel: (subagent: RunningSubagent) => void | Promise<void>;
};

/** Renders one compact running sub-agent row above the parent agent-chat composer. */
export function SubagentRow({ subagent, cancelState, onOpen, onCancel }: Props) {
  const { t } = useTranslation();
  const { rowId } = subagent;

  return (
    <Paper
      elevation={0}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 0.75,
        border: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <Box
        component="button"
        type="button"
        data-testid={`subagent-row-button-${rowId}`}
        onClick={() => {
          onOpen(subagent);
        }}
        sx={{
          appearance: "none",
          border: 0,
          background: "transparent",
          padding: 0,
          margin: 0,
          minWidth: 0,
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          cursor: "pointer",
          textAlign: "left",
          color: "inherit",
        }}
      >
        {subagent.state === "running" ? (
          <Tooltip title={t("agentChat.subagent.running")} placement="top">
            <Box
              component="span"
              data-testid={`subagent-row-running-icon-${rowId}`}
              aria-label={t("agentChat.subagent.running")}
              sx={{
                display: "inline-flex",
                color: "primary.main",
                animation: "subagent-row-spin 1s linear infinite",
                "@keyframes subagent-row-spin": {
                  from: { transform: "rotate(0deg)" },
                  to: { transform: "rotate(360deg)" },
                },
              }}
            >
              <LuLoaderCircle size={14} aria-hidden />
            </Box>
          </Tooltip>
        ) : null}
        <LuBot size={16} aria-hidden />
        <Typography variant="body2" sx={{ fontWeight: 600, flexShrink: 0 }}>
          {subagent.agentName}
        </Typography>
        <Typography
          variant="body2"
          noWrap
          data-testid={`subagent-row-summary-${rowId}`}
          sx={{
            color: "text.secondary",
            minWidth: 0,
            flex: 1,
          }}
        >
          {subagent.promptSummary}
        </Typography>
        <Typography
          variant="caption"
          data-testid={`subagent-row-state-${rowId}`}
          sx={{ color: "text.secondary", flexShrink: 0 }}
        >
          {t(`agentChat.subagent.states.${subagent.state}`)}
        </Typography>
      </Box>
      {subagent.state === "running" ? (
        <Tooltip title={t(cancelFeedbackKey(cancelState))} placement="top">
          <span>
            <IconButton
              aria-label={t("agentChat.subagent.cancelNamed", { name: subagent.agentName })}
              disabled={isCancelUnavailable(cancelState)}
              onClick={(event) => {
                event.stopPropagation();
                void onCancel(subagent);
              }}
              sx={{
                p: 0.5,
                border: 1,
                borderColor: cancelState?.status === "failed" ? "warning.main" : "divider",
                bgcolor: "background.paper",
                flexShrink: 0,
              }}
            >
              {cancelState?.status === "cancelling" ? (
                <Box
                  data-testid={`subagent-row-cancelling-icon-${rowId}`}
                  sx={{
                    display: "inline-flex",
                    animation: "subagent-row-spin 1s linear infinite",
                    "@keyframes subagent-row-spin": {
                      from: { transform: "rotate(0deg)" },
                      to: { transform: "rotate(360deg)" },
                    },
                  }}
                >
                  <LuLoaderCircle size={14} />
                </Box>
              ) : cancelState?.status === "failed" && cancelState.reason === "missing" ? (
                <LuTriangleAlert size={14} aria-hidden />
              ) : cancelState?.status === "failed" ? (
                <LuRefreshCw size={14} aria-hidden />
              ) : (
                <LuX size={14} />
              )}
            </IconButton>
          </span>
        </Tooltip>
      ) : null}
    </Paper>
  );
}

function isCancelUnavailable(cancelState: AgentSubagentCancelState | undefined): boolean {
  return cancelState?.status === "cancelling" || cancelState?.reason === "missing";
}

function cancelFeedbackKey(cancelState: AgentSubagentCancelState | undefined): string {
  if (cancelState?.status === "cancelling") return "agentChat.subagent.cancelling";
  if (cancelState?.status !== "failed") return "agentChat.subagent.cancel";
  return cancelState.reason === "missing" ? "agentChat.subagent.noLiveRun" : "agentChat.subagent.cancelFailed";
}
