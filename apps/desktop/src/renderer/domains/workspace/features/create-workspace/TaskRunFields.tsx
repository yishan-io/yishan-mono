import { Box, Stack, TextField } from "@mui/material";
import { ModelSelect } from "@renderer/domains/model";
import { AgentSelect } from "@renderer/ui/agent/AgentSelect";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { LuSparkles } from "react-icons/lu";
import type { TaskRunAgent } from "./useTaskRunAgents";

type Props = {
  prompt: string;
  onPromptChange: (prompt: string) => void;
  model: string;
  onModelChange: (model: string) => void;
  agents: TaskRunAgent[];
  agent: TaskRunAgent;
  onAgentChange: (agent: TaskRunAgent) => void;
  disabled: boolean;
};

/**
 * The optional task run in the new workspace: what to do, which agent does it, and with which of that agent's
 * models (none picked means the agent's default). Both run it in a chat; Claude Code runs in a terminal instead when the user set it so.
 */
export function TaskRunFields({
  prompt,
  onPromptChange,
  model,
  onModelChange,
  agents,
  agent,
  onAgentChange,
  disabled,
}: Props) {
  const { t } = useTranslation();

  return (
    <FormField
      label={
        <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
          <LuSparkles size={14} />
          {t("workspace.create.taskRun")}
        </Box>
      }
    >
      <Stack spacing={1}>
        <TextField
          fullWidth
          value={prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          placeholder={t("workspace.create.taskPrompt")}
          disabled={disabled}
          multiline
          minRows={2}
          maxRows={4}
        />
        {agents.length > 1 ? (
          <AgentSelect
            agents={agents}
            value={agent}
            disabled={disabled}
            ariaLabel={t("workspace.create.taskAgent")}
            onChange={onAgentChange}
          />
        ) : null}
        <ModelSelect
          fullWidth
          agent={agent}
          value={model}
          emptyLabel={t("workspace.create.taskModel")}
          disabled={disabled}
          onChange={onModelChange}
          field={{ label: t("workspace.create.taskModelLabel") }}
        />
      </Stack>
    </FormField>
  );
}
