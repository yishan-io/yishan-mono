import { Box, Stack, TextField, Typography } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { useTranslation } from "react-i18next";
import { LuSparkles } from "react-icons/lu";
import { ModelSelect } from "../select-model";
import { useAgentModels } from "./useAgentModels";

export type TaskRunSectionProps = {
  taskPrompt: string;
  onTaskPromptChange: (prompt: string) => void;
  taskModel: string;
  onTaskModelChange: (model: string) => void;
  isCreatingWorkspace: boolean;
};

/** Renders optional Pi task-run fields for workspace creation. */
export function TaskRunSection({
  taskPrompt,
  onTaskPromptChange,
  taskModel,
  onTaskModelChange,
  isCreatingWorkspace,
}: TaskRunSectionProps) {
  const { t } = useTranslation();
  const { agentModels, loadingAgentModels } = useAgentModels({
    taskAgentKind: "pi",
    listAgentModels: (input) => daemonClient.call("agent.listModels", input),
  });

  return (
    <Box>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 0.75,
          mb: 0.5,
        }}
      >
        <LuSparkles size={14} />
        <Typography variant="caption" color="textSecondary">
          {t("workspace.create.taskRun")}
        </Typography>
      </Stack>
      <Stack spacing={1.5}>
        <TextField
          fullWidth
          value={taskPrompt}
          onChange={(event) => onTaskPromptChange(event.target.value)}
          placeholder={t("workspace.create.taskPrompt")}
          disabled={isCreatingWorkspace}
          multiline
          minRows={2}
          maxRows={4}
        />
        <ModelSelect
          fullWidth
          models={agentModels}
          value={taskModel}
          emptyLabel={t("workspace.create.taskModel")}
          disabled={isCreatingWorkspace || loadingAgentModels}
          onChange={onTaskModelChange}
        />
      </Stack>
    </Box>
  );
}
