import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { SubagentRow } from "../session/SubagentRow";
import { useSubagentActions } from "./useSubagentActions";

type Props = { tabId: string };

/** Renders the running sub-agent rows above the composer input. */
export function SubagentList({ tabId }: Props) {
  const { t } = useTranslation();
  const {
    runningSubagents,
    subagentSessionEndedAtMs,
    subagentProgressTargets,
    subagentCancelStates,
    handleOpenSubagent,
    handleCancelSubagent,
  } = useSubagentActions(tabId);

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
        {t("agentChat.subagent.title")}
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
          <SubagentRow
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
