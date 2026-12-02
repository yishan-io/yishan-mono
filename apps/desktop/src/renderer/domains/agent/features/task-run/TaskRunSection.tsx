import { Box, Stack, TextField, Typography } from "@mui/material";
import { call } from "@renderer/rpc";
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
  const { agentModels, loadingAgentModels } = useAgentModels({
    taskAgentKind: "pi",
    listAgentModels: (input) => call("agent.listModels", input),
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
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
          }}
        >
          Task run (optional)
        </Typography>
      </Stack>
      <Stack spacing={1.5}>
        <TextField
          fullWidth
          value={taskPrompt}
          onChange={(event) => onTaskPromptChange(event.target.value)}
          placeholder="Task description / prompt"
          disabled={isCreatingWorkspace}
          multiline
          minRows={2}
          maxRows={4}
        />
        <ModelSelect
          fullWidth
          models={agentModels}
          value={taskModel}
          emptyLabel="Model (optional)"
          disabled={isCreatingWorkspace || loadingAgentModels}
          onChange={onTaskModelChange}
        />
      </Stack>
    </Box>
  );
}
