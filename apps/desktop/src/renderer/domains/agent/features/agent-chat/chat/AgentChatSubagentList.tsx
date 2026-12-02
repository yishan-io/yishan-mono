import { Box, Typography } from "@mui/material";
import { AgentChatSubagentRow } from "../session/AgentChatSubagentRow";
import { useAgentChatSubagentActions } from "./useAgentChatSubagentActions";

type Props = { tabId: string };

/** Renders the running sub-agent rows above the composer input. */
export function AgentChatSubagentList({ tabId }: Props) {
  const {
    runningSubagents,
    subagentSessionEndedAtMs,
    subagentProgressTargets,
    subagentCancelStates,
    handleOpenSubagent,
    handleCancelSubagent,
  } = useAgentChatSubagentActions(tabId);

  if (runningSubagents.length === 0) {
    return null;
  }

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 0.75,
        px: 0.5,
        py: 0.25,
        borderRadius: 1,
        bgcolor: "action.hover",
      }}
    >
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          px: 0.5,
          fontWeight: 700,
        }}
      >
        Sub-agents
      </Typography>
      {runningSubagents.map((subagent) => {
        // Interrupted rows (pre-death) get no cancel; live rows cancel via real ids or a unique progress target.
        const isInterrupted =
          subagentSessionEndedAtMs !== null && (subagent.startedAtMs ?? 0) < subagentSessionEndedAtMs;
        const hasUniqueLiveTarget =
          subagentProgressTargets.filter((target) => target.agentName === subagent.agentName).length === 1;
        const canCancel =
          subagent.state === "running" &&
          !isInterrupted &&
          Boolean(subagent.agentId || subagent.childSessionId || hasUniqueLiveTarget);

        return (
          <AgentChatSubagentRow
            key={subagent.rowId}
            subagent={subagent}
            isInterrupted={isInterrupted}
            canCancel={canCancel}
            cancelState={subagentCancelStates[subagent.childSessionId ?? subagent.rowId]}
            onOpen={handleOpenSubagent}
            onCancel={handleCancelSubagent}
          />
        );
      })}
    </Box>
  );
}
