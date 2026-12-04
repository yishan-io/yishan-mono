import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { SubagentRow } from "../session/SubagentRow";
import { useSubagentActions } from "./useSubagentActions";

type Props = { tabId: string };

/** Renders the running sub-agent rows above the composer input. */
export function SubagentList({ tabId }: Props) {
  const { t } = useTranslation();
  const { runningSubagents, subagentCancelStates, handleOpenSubagent, handleCancelSubagent } =
    useSubagentActions(tabId);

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
