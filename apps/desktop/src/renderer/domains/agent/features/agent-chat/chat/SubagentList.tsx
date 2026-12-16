import { Box } from "@mui/material";
import { SubagentRow } from "../session/SubagentRow";
import { useSubagentActions } from "./useSubagentActions";

type Props = { tabId: string };

/** The running sub-agents, one row each, under the composer's running summary. */
export function SubagentList({ tabId }: Props) {
  const { runningSubagents, subagentCancelStates, handleOpenSubagent, handleCancelSubagent } =
    useSubagentActions(tabId);

  if (runningSubagents.length === 0) {
    return null;
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
      {runningSubagents.map((subagent) => (
        <SubagentRow
          key={subagent.rowId}
          subagent={subagent}
          cancelState={subagentCancelStates[subagent.rowId]}
          onOpen={handleOpenSubagent}
          onCancel={handleCancelSubagent}
        />
      ))}
    </Box>
  );
}
